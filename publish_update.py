"""Stage a stable XPI and its Zotero update feed in a release-assets checkout."""
import hashlib
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

BASE = "https://raw.githubusercontent.com/skq1998/zotero-md-annotations/release-assets/"
ADDON = "zotero-md-annotations@zhoas.com"


def version_key(version):
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version):
        raise ValueError(f"Expected a stable version, got {version}")
    return tuple(map(int, version.split(".")))


def stage(xpi, tag, directory):
    with ZipFile(xpi) as package:
        if package.testzip():
            raise ValueError("Corrupt XPI")
        manifest = json.loads(package.read("manifest.json"))
    version = manifest["version"]
    key = version_key(version)
    if tag != f"v{version}" or xpi.name != f"zotero-md-annotations-release_{tag}.xpi":
        raise ValueError("Tag, XPI filename and manifest version must agree")
    app = manifest["applications"]["zotero"]
    if app["id"] != ADDON or app["update_url"] != BASE + "updates.json":
        raise ValueError("Unexpected plugin ID or update URL")

    feed = directory / "updates.json"
    if feed.exists():
        previous = json.loads(feed.read_text())["addons"][ADDON]["updates"]
        if any(version_key(item["version"]) >= key for item in previous):
            raise ValueError("Refusing to overwrite an existing version or downgrade the feed")
    payload = xpi.read_bytes()
    item = {
        "version": version,
        "update_link": BASE + xpi.name,
        "update_hash": "sha256:" + hashlib.sha256(payload).hexdigest(),
        "applications": {"zotero": {
            field: app[field] for field in ("strict_min_version", "strict_max_version")
        }},
    }
    # Publish both files in one commit so the feed never points at a pending build.
    with (directory / xpi.name).open("xb") as target:
        target.write(payload)
    data = {"addons": {ADDON: {"updates": [item]}}}
    feed.write_text(json.dumps(data, indent=2) + "\n")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("Usage: python publish_update.py <xpi> <vX.Y.Z> <release-assets checkout>")
    stage(Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]))
