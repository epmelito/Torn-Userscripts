"""Generate history and strategy diagnostics with the original archived Python modules."""

import argparse
from contextlib import contextmanager
import hashlib
import importlib.util
import itertools
import json
import os
from pathlib import Path
import sys
import tempfile
import zipfile

# The archived reference uses assertions for data invariants.
if sys.flags.optimize or os.environ.get("PYTHONOPTIMIZE") not in (None, "", "0"):
    raise RuntimeError("Reference generation requires unoptimized Python. Remove -O and unset PYTHONOPTIMIZE.")

import numba
import numpy as np
import pandas as pd


FIXTURES = Path(__file__).resolve().parent
MANIFEST_SHA256 = "5bf03bb7dcec3dc0259ac97e21a3fb7538e922200af8d664884c0a80c1b1cc0f"
HOURLY_ARCHIVE = "tornsy_hourly_20230801_20261208.zip"
FROZEN_PLAN = "phase6g_frozen_plan.json"
RULES = ("dip7", "dip_flow", "range20")
REFERENCE_SOURCES = (
    "phase6b_feature_screen.py",
    "phase6b_remaining_features.py",
    "phase6c_strategy_reproduction.py",
    "phase6e_portfolio.py",
)
REFERENCE_FILES = (
    *REFERENCE_SOURCES,
    "Smart Stock Vault-10.3.1.user.js",
    HOURLY_ARCHIVE,
    FROZEN_PLAN,
)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def verify_reference(root):
    data = (root / "research_artifact_manifest.json").read_bytes()
    if sha256(data) != MANIFEST_SHA256:
        raise ValueError("Reference manifest SHA-256 mismatch")
    files = json.loads(data)["files"]
    for name in REFERENCE_FILES:
        contents = (root / name).read_bytes()
        if len(contents) != files[name]["bytes"] or sha256(contents) != files[name]["sha256"]:
            raise ValueError(f"Reference file integrity mismatch: {name}")
    plan = json.loads((root / FROZEN_PLAN).read_bytes())
    configurations = [
        (row["rule"], row["slots"], row["utc_offset_hours"])
        for row in plan["configs"] if row["rule"] in RULES
    ]
    if sorted(configurations) != sorted(itertools.product(RULES, (5, 10), (0, 6))):
        raise ValueError("Frozen strategy configurations differ from the approved twelve")
    return {name: files[name]["sha256"] for name in REFERENCE_FILES}


@contextmanager
def verified_reference_modules(root):
    hashes = verify_reference(root)
    paths = {Path(name).stem: root / name for name in REFERENCE_SOURCES}
    if paths.keys() & sys.modules.keys():
        raise RuntimeError("Reference modules must be loaded from the verified extraction in a fresh process")

    with tempfile.TemporaryDirectory(prefix="stock-reference-cache-") as cache:
        previous_prefix = sys.pycache_prefix
        previous_write_setting = sys.dont_write_bytecode
        sys.pycache_prefix = cache
        sys.dont_write_bytecode = True
        modules = {}
        try:
            # Load the verified files in dependency order without putting the extraction on sys.path.
            for name, path in paths.items():
                spec = importlib.util.spec_from_file_location(name, path)
                if spec is None or spec.loader is None:
                    raise ImportError(f"Unable to load verified reference source: {path.name}")
                module = importlib.util.module_from_spec(spec)
                sys.modules[name] = modules[name] = module
                spec.loader.exec_module(module)
            yield hashes, modules
        finally:
            for name in modules:
                del sys.modules[name]
            sys.pycache_prefix = previous_prefix
            sys.dont_write_bytecode = previous_write_setting


def fixture_entry(name):
    # Keep the ZIP fingerprint independent of generation time and host metadata.
    entry = zipfile.ZipInfo(name)
    entry.create_system = 0
    return entry


def write_synthetic_archive(path, spec, missing_stock_hour=None):
    fields = ("open", "high", "low", "close", "outstandingShares")
    edits = {(e["symbol"], e["offset"]): e for e in spec["overrides"]}
    duplicate = spec["identicalDuplicate"]
    start = spec["startHour"]
    responses = {}
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_STORED) as archive:
        for symbol in spec["symbols"]:
            rows = []
            for offset in range(spec["hours"]):
                if offset in spec["missingMarketHours"] or (symbol, offset) == missing_stock_hour:
                    continue
                values = spec["base"] | edits.get((symbol, offset), {})
                row = [start + offset * 3600, *(values[field] for field in fields)]
                rows.append(row)
                if symbol == duplicate["symbol"] and offset == duplicate["offset"]:
                    rows.append(row)
            name = f"{symbol}.json"
            data = json.dumps({"data": rows}, separators=(",", ":")).encode("ascii")
            archive.writestr(fixture_entry(name), data)
            responses[name] = {
                "stock": symbol, "interval": "h1", "from": start,
                "to": start + (spec["hours"] - 1) * 3600, "sha256": sha256(data),
            }
        archive.writestr(fixture_entry("manifest.json"), json.dumps({"responses": responses}, separators=(",", ":")))


def prepare_with_share_growth(prepare, archive):
    share_growth = None

    def capture(frame, event, result):
        nonlocal share_growth
        if event == "return" and frame.f_code is prepare.__code__ and result is not None:
            share_growth = frame.f_locals["flow"]

    previous_profiler = sys.getprofile()
    sys.setprofile(capture)
    try:
        prepared = prepare(archive)
    finally:
        sys.setprofile(previous_profiler)
    if share_growth is None:
        raise RuntimeError("Original prepare did not expose share growth")
    return prepared, share_growth


@numba.njit(cache=False)
def compiled_argsort(scores):
    # Isolate the same compiled sort expression used by the archived simulator.
    return np.argsort(scores)


def compiled_ranking(rules, symbols, offset, strategy):
    mask, rank, _, _ = rules[strategy]
    scores = rank[offset].copy()
    scores[~mask[offset] | ~np.isfinite(scores)] = np.inf
    return [
        {"symbol": symbols[j], "score": float(scores[j])}
        for j in compiled_argsort(scores) if np.isfinite(scores[j])
    ]


def main(root, output):
    with verified_reference_modules(root) as (hashes, modules):
        generate(root, output, hashes, modules)


def generate(root, output, hashes, modules):
    spec_text = (FIXTURES / "history-input.json").read_text(encoding="utf-8")
    spec = json.loads(spec_text)
    loader = modules["phase6b_feature_screen"]
    matrices = modules["phase6c_strategy_reproduction"]
    portfolio = modules["phase6e_portfolio"]

    _, historical_closes = loader.load(root / HOURLY_ARCHIVE)
    universe = list(historical_closes.columns)
    if universe != spec["symbols"]:
        raise ValueError("Synthetic symbols differ from the reference universe")

    # Apply the same in-process date wiring as the frozen test to the synthetic window.
    start = pd.Timestamp(spec["startHour"], unit="s", tz="UTC")
    if loader.START != start or matrices.START != start:
        raise ValueError("Synthetic start differs from the original reference start")
    loader.END = matrices.END = start + pd.Timedelta(hours=spec["hours"])
    with tempfile.TemporaryDirectory() as working:
        archive = Path(working) / "synthetic-hourly.zip"
        write_synthetic_archive(archive, spec)
        input_archive_hash = sha256(archive.read_bytes())
        (_, closes, rules, symbols), share_growth = prepare_with_share_growth(portfolio.prepare, archive)
        if symbols != universe or len(closes) != spec["hours"]:
            raise RuntimeError("Original prepare returned an unexpected symbol universe or time grid")

        # A separate variant violates the original loader's all-or-none close invariant.
        partial = ("SYM", 719)
        write_synthetic_archive(archive, spec, missing_stock_hour=partial)
        try:
            loader.load(archive)
        except AssertionError:
            partially_missing_hour_rejected = True
        else:
            raise AssertionError("Original loader accepted a partially missing market hour")

    def finite_or_null(value):
        return float(value) if np.isfinite(value) else None

    probes = []
    for probe in spec["probes"]:
        i, j = probe["signalOffset"], symbols.index(probe["symbol"])
        probes.append(probe | {
            "dip7Rank": finite_or_null(rules["dip7"][1][i, j]),
            "dip7Eligible": bool(rules["dip7"][0][i, j]),
            "shareGrowth24h": finite_or_null(share_growth.iat[i, j]),
            "dipFlowEligible": bool(rules["dip_flow"][0][i, j]),
            "range20Rank": finite_or_null(rules["range20"][1][i, j]),
            "range20Eligible": bool(rules["range20"][0][i, j]),
        })

    result = {
        "inputSha256": sha256(spec_text.encode("utf-8")),
        "syntheticArchiveSha256": input_archive_hash,
        "referenceManifestSha256": MANIFEST_SHA256,
        "referenceSha256": hashes,
        "versions": {
            "python": sys.version.split()[0], "numpy": np.__version__,
            "pandas": pd.__version__, "numba": numba.__version__,
        },
        "referenceUniverse": universe,
        "partialMarketHourVariant": {
            "symbol": partial[0], "offset": partial[1], "rejectedByLoader": partially_missing_hour_rejected,
        },
        "probes": probes,
        "compiledRankings": [
            {"signalOffset": offset, **{
                strategy: compiled_ranking(rules, symbols, offset, strategy) for strategy in RULES
            }}
            for offset in spec["rankingSignalOffsets"]
        ],
    }
    output.write_bytes((json.dumps(result, indent=2, allow_nan=False) + "\n").encode("utf-8"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference_dir", type=Path, help="directory containing the extracted original archive")
    parser.add_argument("output", type=Path, help="output JSON path")
    args = parser.parse_args()
    main(args.reference_dir.resolve(), args.output)
