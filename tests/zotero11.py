"""Linux integration check. Run with the path to the Zotero 11 executable."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile


def pdf():
    """One local test page with the word 'Mathdown' at the highlight coordinates."""
    content = b"BT /F1 16 Tf 50 606 Td (Mathdown) Tj ET\n"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"endstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    data = b"%PDF-1.4\n"
    offsets = b"0000000000 65535 f \n"
    for i, obj in enumerate(objects, 1):
        offsets += b"%010d 00000 n \n" % len(data)
        data += b"%d 0 obj\n" % i + obj + b"\nendobj\n"
    start = len(data)
    return (data + b"xref\n0 6\n" + offsets +
            b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % start)


def check(executable, home, method):
    root = Path(__file__).resolve().parents[1]
    manifest = json.loads((root / "manifest.json").read_text())
    xpi = root / f"zotero-md-annotations-release_v{manifest['version']}.xpi"
    with ZipFile(xpi) as package:
        if json.loads(package.read("manifest.json")) != manifest:
            sys.exit("Manifest mismatch. Rebuild the XPI.")
    profile, data = home / "profile", home / "data"
    harness = profile / "extensions" / "mathdown-test@local"
    harness.mkdir(parents=True)
    data.mkdir()
    prefs = {"extensions.autoDisableScopes": 0, "extensions.enabledScopes": 15,
             "extensions.zotero.dataDir": str(data), "extensions.zotero.useDataDir": True,
             "extensions.zotero.firstRun": False, "extensions.update.enabled": False}
    (profile / "user.js").write_text("".join(
        f"user_pref({json.dumps(key)}, {json.dumps(value)});\n" for key, value in prefs.items()))
    shutil.copyfile(xpi, harness.parent / (manifest["applications"]["zotero"]["id"] + ".xpi"))
    fixture = {"data": str(data), "file": str(home / "test.pdf"), "result": str(home / "result.json")}
    # Never switch the developer's desktop IME. Exercise Gecko's real
    # Subprocess API against a private, deterministic input-method session.
    commands = home / "bin"
    commands.mkdir()
    for name in ("fcitx5-remote", "fcitx-remote", "ibus"):
        command = commands / name
        command.write_text((root / "tests/support/input-method.sh").read_text() if name == method
                           else "#!/bin/sh\nexit 1\n")
        command.chmod(0o700)
    fixture.update(engine=str(home / "engine"), english="xkb:us::eng" if method == "ibus" else "1",
                   previous="libpinyin" if method == "ibus" else "2")
    Path(fixture["engine"]).write_text(fixture["previous"])
    Path(fixture["file"]).write_bytes(pdf())
    script = (root / "tests/support/zotero11.js").read_text(encoding="utf-8")
    (harness / "bootstrap.js").write_text(f"const fixture = {json.dumps(fixture)};\n" + script, encoding="utf-8")
    manifest["name"] = "Mathdown isolated smoke test"
    manifest["applications"]["zotero"]["id"] = harness.name
    (harness / "manifest.json").write_text(json.dumps(manifest))
    env = dict(os.environ, HOME=str(home), TMPDIR=str(home), MOZ_HEADLESS="1",
               PATH=str(commands) + os.pathsep + os.environ["PATH"],
               XDG_CACHE_HOME=str(home / "cache"), XDG_CONFIG_HOME=str(home / "config"),
               XDG_DATA_HOME=str(home / "share"))
    proc = subprocess.run(["timeout", "-k", "10", "90", executable, "-no-remote", "-profile", str(profile), "-debug-text"],
                          env=env, cwd=home, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    result = Path(fixture["result"])
    if not result.exists():
        logs = proc.stdout.decode(errors="replace").splitlines()
        errors = [line for line in logs if harness.name in line or "JavaScript error:" in line]
        sys.exit("No smoke test result.\n" + "\n".join(errors[-10:] or logs[-15:]))
    report = json.loads(result.read_text())
    print(xpi.name, "on Zotero", report["version"], "with simulated", method)
    for step in report["passed"]:
        print("PASS", step)
    if "error" in report:
        for line in proc.stdout.decode(errors="replace").splitlines():
            if "Math input" in line or "JavaScript error:" in line:
                print(line)
        sys.exit(report["error"])
    proc.check_returncode()


if __name__ == "__main__":
    method = sys.argv[2] if len(sys.argv) == 3 else "fcitx5-remote"
    if len(sys.argv) not in (2, 3) or method not in ("fcitx5-remote", "fcitx-remote", "ibus") or not sys.platform.startswith("linux"):
        sys.exit("Usage on Linux: python3 tests/zotero11.py /path/to/zotero [fcitx5-remote|fcitx-remote|ibus]")
    with TemporaryDirectory(prefix="mathdown-") as tmp:
        check(Path(sys.argv[1]).resolve(strict=True), Path(tmp).resolve(), method)
