"""Install the English speech recognizer from Alpha Cephei's Maven artifact."""

import hashlib
import urllib.request
from pathlib import Path
from zipfile import ZipFile

cache = Path(__file__).resolve().parents[1] / ".cache"
cache.mkdir(exist_ok=True)
archive = cache / "model.aar"
url = "https://repo.maven.apache.org/maven2/com/alphacephei/vosk-model-en/0.3.45/vosk-model-en-0.3.45.aar"
digest = "8a5792fccaf873b4745dbd1b3fe19d8a77a15898e806674020eea820424771cd"
if not archive.exists():
    with urllib.request.urlopen(url, timeout=90) as response:
        payload = response.read()
    if hashlib.sha256(payload).hexdigest() != digest:
        raise ValueError("Speech model checksum mismatch")
    archive.write_bytes(payload)
if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
    raise ValueError("Corrupt cached speech archive")
with ZipFile(archive) as source:
    for name in source.namelist():
        if name.startswith("assets/model-en-us/"):
            source.extract(name, cache)
print("English speech model verified")
