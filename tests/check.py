"""Verify the current build without changing the XPI or using the network."""
from hashlib import sha256
import json
from pathlib import Path
from subprocess import run
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
tests = root / "tests"
version = json.loads((root / "manifest.json").read_text(encoding="utf-8"))["version"]
xpi = root / f"zotero-md-annotations-release_v{version}.xpi"


def check(*args):
    run(args, cwd=root, check=True)


with TemporaryDirectory() as folder, ZipFile(xpi) as package:
    # A test against newer sources than the distributable can hide a missing
    # bundle rebuild or a file left out of the installation package.
    for path in [root / "manifest.json", root / "bootstrap.js", *(root / "lib").rglob("*")]:
        if path.is_file() and package.read(path.relative_to(root).as_posix()) != path.read_bytes():
            sys.exit(f"Stale package entry for {path.name}. Rebuild the XPI.")
    package.extractall(folder)
    for file in ("bootstrap.js", "lib/default-rules.js", "lib/latex-suite.js", "lib/snippets/preferences.js", "lib/note-window.js"):
        check("node", "--check", Path(folder) / file)
    for test in sorted(tests.glob("*.mjs")):
        check("node", test)
    for test in sorted(tests.glob("*.cjs")):
        check("node", test, folder)
    check(sys.executable, "-B", tests / "updates.py")

print(f"Verified {xpi.name}  SHA-256 {sha256(xpi.read_bytes()).hexdigest()}")
