"""Install the English speech recognizer from Alpha Cephei's Maven artifact."""

import argparse
import hashlib
import time
import urllib.error
import urllib.request
from pathlib import Path
from zipfile import ZipFile

artifact = "com/alphacephei/vosk-model-en/0.3.45/vosk-model-en-0.3.45.aar"
digest = "8a5792fccaf873b4745dbd1b3fe19d8a77a15898e806674020eea820424771cd"
mirrors = (
    "https://repo.maven.apache.org/maven2/",
    "https://maven-central.storage-download.googleapis.com/maven2/",
)


def download() -> bytes:
    for index, base in enumerate(mirrors):
        try:
            with urllib.request.urlopen(base + artifact, timeout=90) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError) as exc:
            if index == len(mirrors) - 1:
                raise
            if isinstance(exc, urllib.error.HTTPError):
                if exc.code not in {429, 500, 502, 503, 504}:
                    raise
                delay = exc.headers.get("Retry-After", "2")
                time.sleep(int(delay) if delay.isdecimal() else 2)
            print(
                "Model repository temporarily unavailable. Trying Maven Central mirror."
            )
    raise RuntimeError("No speech model repository configured")


def install(cache: Path, destination: Path | None = None):
    cache.mkdir(exist_ok=True)
    archive = cache / "model.aar"
    payload = archive.read_bytes() if archive.exists() else download()
    if hashlib.sha256(payload).hexdigest() != digest:
        raise ValueError("Speech model checksum mismatch")
    if not archive.exists():
        archive.write_bytes(payload)
    with ZipFile(archive) as source:
        for name in source.namelist():
            if name.startswith("assets/model-en-us/"):
                source.extract(name, destination or cache)
    print("English speech model verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--destination", type=Path)
    install(
        Path(__file__).resolve().parents[1] / ".cache", parser.parse_args().destination
    )
