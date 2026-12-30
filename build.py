import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent
version = json.loads((root / "manifest.json").read_text())["version"]
output = root / f"zotero-md-annotations-release_v{version}.xpi"
packages = root / "lib/typst/packages"
index = {}
for manifest in sorted(packages.glob("*/*/*/typst.toml")):
    folder = manifest.parent
    namespace, name, release = folder.relative_to(packages).parts
    spec = f"@{namespace}/{name}:{release}"
    index[spec] = [path.relative_to(folder).as_posix()
                   for path in sorted(folder.rglob("*")) if path.is_file()]

with ZipFile(output, "w", ZIP_DEFLATED) as archive:
    for path in [root / "manifest.json", root / "bootstrap.js", *sorted((root / "lib").rglob("*"))]:
        if path.is_file():
            archive.write(path, path.relative_to(root))
    archive.writestr("lib/typst/packages.json", json.dumps(index))
print(f"Built {output} ({output.stat().st_size} bytes)")
