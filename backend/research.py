"""OCR for a user-selected PNG using an explicitly installed offline engine."""

import os
import struct
import subprocess
import threading
from pathlib import Path

from fastapi import Body, HTTPException

worker = threading.Lock()


def extract(raw: bytes = Body(media_type="application/octet-stream")):
    if len(raw) < 33 or raw[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR":
        raise HTTPException(422, "Select a PNG screenshot.")
    w, h = struct.unpack(">II", raw[16:24])
    if not w or not h or max(w, h) > 8000 or w * h > 16000000:
        raise HTTPException(422, "Choose an image up to 16 megapixels.")
    exe = Path(os.getenv("JARVIS_TESSERACT", ""))
    if (
        not exe.is_absolute()
        or not exe.is_file()
        or exe.suffix.lower() in {".cmd", ".bat"}
    ):
        raise HTTPException(
            422, "Set JARVIS_TESSERACT to the full executable path before starting."
        )
    env = {
        k: v
        for k, v in os.environ.items()
        if k.upper()
        in {"PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TESSDATA_PREFIX", "LANG"}
    }
    if not worker.acquire(blocking=False):
        raise HTTPException(409, "OCR busy.")
    try:
        result = subprocess.run(
            [str(exe), "stdin", "stdout", "-l", "eng"],
            input=raw,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=25,
            check=True,
            env=env,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return result.stdout.decode("utf-8", "replace").strip()[:32000]
    except (OSError, subprocess.SubprocessError):
        raise HTTPException(422, "Check Tesseract and its English language data.")
    finally:
        worker.release()
