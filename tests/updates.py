"""Run against the built XPI, without requiring GitHub access."""
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
import unittest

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
            directory = Path(tmp)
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
