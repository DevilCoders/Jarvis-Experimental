"""Prepare desktop archives and verify the files users will actually download."""

import hashlib
import json
import subprocess
import sys
import tarfile
from pathlib import Path
from zipfile import ZipFile


def verify(entries: set[str], root: str, suffix: str) -> None:
    if any("private-ai" in name.lower().split("/") for name in entries):
        raise ValueError("Private AI files cannot be distributed.")
    required = {
        f"{root}/Jarvis{suffix}",
        f"{root}/resources/app/desktop/main.cjs",
        f"{root}/resources/app/package.json",
        f"{root}/resources/service/service{suffix}",
        f"{root}/resources/service/_internal/dist/index.html",
        f"{root}/resources/service/_internal/.cache/assets/model-en-us/am/final.mdl",
    }
    missing = required - entries
    if missing:
        raise ValueError(f"Missing files in {root}: {sorted(missing)}")


def distribute(folder: Path, version: str) -> None:
    windows = sys.platform == "win32"
    root = "Jarvis-win32-x64" if windows else "Jarvis-linux-x64"
    manifest = folder / root / "resources/app/package.json"
    if json.loads(manifest.read_text(encoding="utf-8"))["version"] != version:
        raise ValueError("Desktop version does not match package.json")
    if windows:
        archive = folder / "Jarvis-windows-x64.zip"
        with ZipFile(archive) as portable:
            broken = portable.testzip()
            if broken:
                raise ValueError(f"Corrupt portable application file: {broken}")
            verify(
                {name.replace("\\", "/") for name in portable.namelist()}, root, ".exe"
            )
        downloads = [archive, folder / "Jarvis-Setup-x64.exe"]
        cert = folder / "Jarvis-windows.pem"
    else:
        archive = folder / "Jarvis-linux-x64.tar.gz"
        with tarfile.open(archive, "w:gz", compresslevel=5) as bundle:
            bundle.add(folder / root, arcname=root)
        with tarfile.open(archive) as bundle:
            verify(set(bundle.getnames()), root, "")
            for name in ("Jarvis", "resources/service/service"):
                if not bundle.getmember(f"{root}/{name}").mode & 0o111:
                    raise ValueError(f"Missing executable permission on {name}")
        subprocess.run(
            ["bash", Path(__file__).with_name("sign-linux.sh"), folder], check=True
        )
        downloads = [archive]
        cert = folder / "Jarvis-linux.pem"
    artifacts = (
        downloads + [cert] + [path.with_name(path.name + ".sig") for path in downloads]
    )
    lines = []
    for artifact in artifacts:
        with artifact.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        lines.append(f"{digest}  {artifact.name}\n")
        print(f"Verified {artifact}")
    (folder / "SHA256SUMS").write_text("".join(lines), encoding="ascii", newline="\n")


if __name__ == "__main__":
    distribute(Path("release"), json.loads(Path("package.json").read_text())["version"])
