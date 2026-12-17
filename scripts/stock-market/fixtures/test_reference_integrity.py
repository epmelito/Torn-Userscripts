"""Verify that both fixture generators fail closed using disposable reference copies."""

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


FIXTURES = Path(__file__).resolve().parent
MANIFEST = "research_artifact_manifest.json"
SOURCE = "phase6b_feature_screen.py"
REFERENCE_SOURCES = (
    SOURCE, "phase6b_remaining_features.py", "phase6c_strategy_reproduction.py", "phase6e_portfolio.py",
)

CACHE_PROBE = """
import pathlib
import py_compile
import runpy
import sys

script, root, output, *sources = sys.argv[1:]
root = pathlib.Path(root)
fixtures = pathlib.Path(script).parent
sys.path.insert(0, str(fixtures))
sys.argv = [script, str(root), output]
source_paths = {str(root / name) for name in sources}
for source in source_paths | {str(fixtures / "generate_history_reference.py")}:
    if not pathlib.Path(py_compile.compile(source, doraise=True)).is_file():
        raise RuntimeError("Reference cache test did not create its baseline cache")

prefixes = set()
executed = set()
cache_reads = []
original_prefix = sys.pycache_prefix
original_write_setting = sys.dont_write_bytecode

def audit(event, args):
    if event == "open" and isinstance(args[0], str):
        path = pathlib.Path(args[0])
        if path.suffix == ".pyc" and (path.is_relative_to(root) or path.is_relative_to(fixtures)):
            cache_reads.append(path.name)
    if event == "exec" and args[0].co_filename in source_paths:
        executed.add(args[0].co_filename)
        prefixes.add(sys.pycache_prefix)
        if not sys.dont_write_bytecode:
            raise RuntimeError("Reference bytecode writes were enabled")

sys.addaudithook(audit)
runpy.run_path(script, run_name="__main__")
if cache_reads:
    raise RuntimeError(f"Existing reference bytecode was read: {cache_reads}")
if executed != source_paths or len(prefixes) != 1 or None in prefixes or original_prefix in prefixes:
    raise RuntimeError("All four verified sources must execute with the same fresh cache prefix")
if any(pathlib.Path(prefix).exists() for prefix in prefixes):
    raise RuntimeError("Temporary reference cache prefix was not cleaned up")
if sys.pycache_prefix != original_prefix or sys.dont_write_bytecode != original_write_setting:
    raise RuntimeError("Reference loader did not restore the interpreter cache settings")
"""


def verify_rejection(root):
    env = os.environ.copy()
    env.pop("PYTHONOPTIMIZE", None)
    with tempfile.TemporaryDirectory() as working:
        working = Path(working)
        reference = working / "reference"
        reference.mkdir()
        for name in (MANIFEST, SOURCE):
            shutil.copyfile(root / name, reference / name)
        manifest = reference / MANIFEST
        source = reference / SOURCE
        manifest_original = manifest.read_bytes()
        source_original = source.read_bytes()
        output = working / "unexpected.json"

        def rejects(flags, child_env, message):
            for kind in ("history", "exit"):
                script = FIXTURES / f"generate_{kind}_reference.py"
                result = subprocess.run(
                    [sys.executable, "-B", "-X", "utf8", *flags, str(script), str(reference), str(output)],
                    env=child_env, capture_output=True, text=True, encoding="utf-8",
                )
                if result.returncode == 0 or message not in result.stderr or output.exists():
                    raise RuntimeError(f"{kind} generator did not reject {message}: {result.stderr}")

        rejects(["-O"], env, "requires unoptimized Python")
        rejects([], env | {"PYTHONOPTIMIZE": "1"}, "requires unoptimized Python")
        manifest.write_bytes(manifest_original + b" ")
        rejects([], env, "Reference manifest SHA-256 mismatch")
        manifest.write_bytes(manifest_original)
        source.write_bytes(bytes([source_original[0] ^ 1]) + source_original[1:])
        rejects([], env, f"Reference file integrity mismatch: {SOURCE}")
    print("Both generators rejected -O, PYTHONOPTIMIZE, a modified manifest and a same-length modified source.")


def verify_cache_isolation(root):
    env = os.environ.copy()
    for key in ("PYTHONOPTIMIZE", "PYTHONPYCACHEPREFIX", "PYTHONDONTWRITEBYTECODE"):
        env.pop(key, None)
    with tempfile.TemporaryDirectory() as working:
        working = Path(working)
        reference = working / "reference"
        shutil.copytree(root, reference, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "*.nbi", "*.nbc"))
        fixture_copy = working / "fixtures"
        shutil.copytree(FIXTURES, fixture_copy, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
        for kind in ("history", "exit"):
            script = fixture_copy / f"generate_{kind}_reference.py"
            output = working / f"{kind}.json"
            subprocess.run(
                [sys.executable, "-X", "utf8", "-c", CACHE_PROBE, str(script), str(reference),
                 str(output), *REFERENCE_SOURCES],
                env=env, check=True,
            )
            if output.read_bytes() != (FIXTURES / f"{kind}-reference.json").read_bytes():
                raise RuntimeError(f"{kind} generator differed from the recorded fixture")
    print("Both generators ignored pre-existing reference bytecode, cleaned up the isolated cache, and reproduced their fixtures.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference_dir", type=Path)
    args = parser.parse_args()
    verify_rejection(args.reference_dir)
    verify_cache_isolation(args.reference_dir)
