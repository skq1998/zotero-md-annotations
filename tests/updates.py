"""Run against the built XPI, without requiring GitHub access."""
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
import unittest
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from publish_update import stage


class UpdateTests(unittest.TestCase):
    def test_feed(self):
        manifest = json.loads((root / "manifest.json").read_text())
        version = manifest["version"]
        tag = "v" + version
        xpi = root / f"zotero-md-annotations-release_{tag}.xpi"
        app = manifest["applications"]["zotero"]
        with TemporaryDirectory() as tmp:
            directory = Path(tmp) / "feed"
            directory.mkdir()
            with ZipFile(xpi) as package:
                self.assertEqual(json.loads(package.read("manifest.json")), manifest)
                if "-" in version:
                    self.assertRegex(version, r"^\d+\.\d+\.\d+-beta\.\d+$")
                    # A beta must never be accepted by the public update feed.
                    with self.assertRaisesRegex(ValueError, "stable version"):
                        stage(xpi, tag, directory)
                    self.assertEqual(list(directory.iterdir()), [])
                    # Also exercise the actual stable path with an isolated
                    # fixture. Do not edit the installed or distributable XPI.
                    version = manifest["version"] = version.split("-")[0]
                    tag = "v" + version
                    xpi = Path(tmp) / f"zotero-md-annotations-release_{tag}.xpi"
                    with ZipFile(xpi, "w") as fixture:
                        for info in package.infolist():
                            data = (json.dumps(manifest) if info.filename == "manifest.json"
                                    else package.read(info))
                            fixture.writestr(info, data)
            with self.assertRaises(ValueError):
                stage(xpi, tag + "-beta", directory)
            stage(xpi, tag, directory)
            feed = directory / "updates.json"
            entry, = json.loads(feed.read_text())["addons"][app["id"]]["updates"]
            self.assertEqual(entry["version"], version)
            self.assertEqual(entry["update_link"], app["update_url"].replace("updates.json", xpi.name))
            self.assertEqual(entry["update_hash"], "sha256:" + sha256(xpi.read_bytes()).hexdigest())
            self.assertEqual((directory / xpi.name).read_bytes(), xpi.read_bytes())
            for key in ("strict_min_version", "strict_max_version"):
                self.assertEqual(entry["applications"]["zotero"][key], app[key])
            with self.assertRaisesRegex(ValueError, "downgrade"):
                stage(xpi, tag, directory)


if __name__ == "__main__":
    unittest.main()
