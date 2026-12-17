"""Probe the archived frozen simulator with synthetic single-share inputs."""

import argparse
import json
import math
from pathlib import Path
from runpy import run_path
import sys

# Read the shared loader from the current checkout rather than its import cache.
reference_tools = run_path(str(Path(__file__).with_name("generate_history_reference.py")))
FROZEN_PLAN = reference_tools["FROZEN_PLAN"]
RULES = reference_tools["RULES"]
sha256 = reference_tools["sha256"]
verified_reference_modules = reference_tools["verified_reference_modules"]

import numba
import numpy as np
import pandas as pd


def diagnostic(sim, config, probe):
    entry_hour = config["entry_interval_hours"]
    target_hour = entry_hour + config["exit_interval_hours"]
    deadline = entry_hour + config["cap_hours"]
    end = deadline + 3
    entry = probe["entryPrice"]
    opens = np.full((end + 1, 1), probe["valuationPrice"])
    closes = np.full_like(opens, entry)
    opens[entry_hour, 0] = entry
    if "completedClose" in probe:
        closes[target_hour - 1, 0] = probe["completedClose"]
    if probe.get("gapAtDeadline"):
        opens[deadline, 0] = closes[deadline, 0] = np.nan
    mask = np.zeros_like(opens, dtype=bool)
    mask[entry_hour - 1, 0] = True
    ranks = np.zeros_like(opens)
    unused = np.full_like(opens, np.nan)
    args = (
        opens, closes, mask, ranks, unused, unused, 0, end, config["slots"],
        config["cap_hours"], config["target_net"], -1., config["entry_interval_hours"],
        config["exit_interval_hours"], probe["fee"], entry * (config["slots"] + 1),
        0., end, -1, config["native_mode"],
    )
    trace = {}

    def capture(frame, event, result):
        if event == "return" and frame.f_code is sim.py_func.__code__ and result is not None:
            values = frame.f_locals
            trace["targetPrice"] = float(values["tp"][0])
            if values["paid"] != entry or values["gross"] != probe["valuationPrice"]:
                raise RuntimeError("Reference proceeds did not represent the expected single share")
            trace["netReturn"] = float(values["proceeds"] / values["paid"] - 1)

    prior = sys.getprofile()
    sys.setprofile(capture)
    try:
        interpreted = sim.py_func(*args)
    finally:
        sys.setprofile(prior)
    compiled = sim(*args)
    positions = compiled[3]
    np.testing.assert_equal(positions, interpreted[3])
    if compiled[4][2] != 1:
        raise RuntimeError("Expected exactly one reference trade")
    exit_hour = entry_hour + int(np.flatnonzero(positions[entry_hour:] == 0)[0])
    if compiled[4][6] != exit_hour - entry_hour:
        raise RuntimeError("Reference holding duration differs from the position timeline")
    observed_hours = (target_hour, deadline - 1, deadline, deadline + 1)
    return {
        "input": probe,
        **trace,
        "entryHour": entry_hour, "targetAssessmentHour": target_hour, "deadlineHour": deadline,
        "historicalExitHour": exit_hour, "historicalLateExits": int(compiled[4][8]),
        "positionsAtHours": {str(h): int(positions[h]) if np.isfinite(positions[h]) else None for h in observed_hours},
    }


def main(root, output):
    with verified_reference_modules(root) as (hashes, modules):
        generate(root, output, hashes, modules["phase6e_portfolio"].sim)


def generate(root, output, hashes, sim):
    plan = json.loads((root / FROZEN_PLAN).read_bytes())
    configs = [item for item in plan["configs"] if item["rule"] in RULES]
    primary = next(item for item in configs if item["rule"] == "dip7" and item["role"] == "primary")
    inputs = [
        {"name": "negative-with-fee", "entryPrice": 91., "valuationPrice": 90., "fee": primary["fee"]},
        {"name": "negative-without-fee", "entryPrice": 91., "valuationPrice": 90., "fee": 0.},
        {"name": "deadline-gap", "entryPrice": 100., "valuationPrice": 99., "fee": primary["fee"], "gapAtDeadline": True},
    ]
    diagnostics = [diagnostic(sim, primary, probe) for probe in inputs]
    threshold = diagnostics[0]["targetPrice"]
    for name, close in (
        ("target-below", math.nextafter(threshold, -math.inf)),
        ("target-equal-adverse-open", threshold),
        ("target-above", math.nextafter(threshold, math.inf)),
    ):
        diagnostics.append(diagnostic(sim, primary, inputs[0] | {"name": name, "completedClose": close}))

    result = {
        "referenceSha256": {name: hashes[name] for name in ("phase6e_portfolio.py", FROZEN_PLAN)},
        "versions": {"python": sys.version.split()[0], "numpy": np.__version__, "pandas": pd.__version__, "numba": numba.__version__},
        "frozen": {"initial": plan["initial"], "configs": configs},
        "inputSha256": sha256(json.dumps([item["input"] for item in diagnostics], sort_keys=True).encode("ascii")),
        "diagnostics": diagnostics,
    }
    output.write_bytes((json.dumps(result, indent=2, allow_nan=False) + "\n").encode("utf-8"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference_dir", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    main(args.reference_dir.resolve(), args.output)
