"""Prepare the web assets or build XiaoYanShu for Windows x64 from a source checkout."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
APP = ROOT / "app"
OUT = ROOT / "outputs"


def check(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def prepare_web():
    manifest = json.loads((ASSETS / "manifest.json").read_text(encoding="utf8"))
    seen = set()
    pending = []
    for name, spec in manifest.items():
        src = ASSETS / name
        check(src.parent.resolve() == ASSETS.resolve() and src.suffix == ".zip", name)
        check(hashlib.sha256(src.read_bytes()).hexdigest() == spec["sha256"],
              f"Checksum mismatch in {name}. Restore this archive from the repository.")
        with zipfile.ZipFile(src) as archive:
            check(len(archive.infolist()) == spec["count"], f"Incomplete archive {name}")
            for entry in archive.infolist():
                path = PurePosixPath(entry.filename)
                check(not path.is_absolute() and ".." not in path.parts and "\\" not in entry.filename
                      and path.parts[0] in ("images", "pdf") and not entry.is_dir(), entry.filename)
                dest = APP.joinpath(*path.parts)
                check(dest.resolve().is_relative_to(APP.resolve()) and dest not in seen, entry.filename)
                seen.add(dest)
                data = archive.read(entry)
                if dest.exists():
                    check(dest.read_bytes() == data, f"Local file differs from {name}: {dest}")
                else:
                    pending.append((dest, data))
    for dest, data in pending:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    check(len(list((APP / "images").glob("*.jpg"))) == 293, "Unexpected cover count")
    print(f"Checked {len(seen)} resources, restored {len(pending)}. Open app/index.html for the web UI.")


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)


def powershell(script, *args):
    # Windows PowerShell must find its own built-in modules even when the
    # parent Python process was launched from pwsh or a virtual environment.
    env = {k:v for k,v in os.environ.items() if k.lower() != "psmodulepath"}
    exe = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    subprocess.run([str(exe), "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, *args],
                   env=env, cwd=ROOT, check=True)


def windows(edition):
    check(os.name == "nt" and sys.version_info >= (3, 11), "Use Windows x64 and Python 3.11 or newer.")
    check(shutil.which("curl.exe"), "curl.exe is required.")
    full = edition in ("full", "both")
    if full:
        check(shutil.which("dotnet.exe"), "Install the .NET 10 SDK to build the full edition.")
    run(sys.executable, "-X", "utf8", "translate/build.py")
    run(sys.executable, "-X", "utf8", "translate/verify.py")
    run(sys.executable, "-X", "utf8", "translate/verify_layout_public.py")
    OUT.mkdir(exist_ok=True)
    if edition in ("lite", "both"):
        powershell("desktop/build.ps1", "-RequireReader", "-Output", str(OUT / "XiaoYanShu-Windows-x64-Lite.exe"))
    if full:
        powershell("hy7/build.ps1", "-WithModel")
        run(sys.executable, "-X", "utf8", "hy7/stage.py")
        powershell("desktop/build.ps1", "-RequireReader", "-Full", "-RuntimeDir", str(ROOT / "xys7/full"),
                   "-Output", str(OUT / "XiaoYanShu-Windows-x64-Full.exe"))
    print(f"Finished. See {OUT}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("edition", choices=["web", "lite", "full", "both"])
    args = parser.parse_args()
    prepare_web()
    if args.edition != "web":
        windows(args.edition)

