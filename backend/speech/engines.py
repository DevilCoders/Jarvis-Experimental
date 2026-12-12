"""Optional offline speech tools owned and provisioned by the desktop user."""

import io
import json
import os
import re
import subprocess
import threading
import wave
from pathlib import Path

from fastapi import HTTPException

gate = threading.Lock()


def configured(name):
    exe = Path(os.environ.get("JARVIS_" + name, ""))
    model = Path(os.environ.get("JARVIS_" + name + "_MODEL", ""))
    if (
        exe.is_absolute()
        and exe.is_file()
        and exe.suffix.lower() not in {".cmd", ".bat"}
        and model.is_absolute()
        and model.is_file()
    ):
        return str(exe), str(model)
    return None


def engines():
    return {"whisper": bool(configured("WHISPER")), "piper": bool(configured("PIPER"))}


def execute(engine, raw, *args):
    config = configured(engine)
    if not config:
        raise HTTPException(
            422, f"Configure JARVIS_{engine} and JARVIS_{engine}_MODEL first."
        )
    exe, model = config
    env = {
        k: v
        for k, v in os.environ.items()
        if k.upper()
        in {
            "PATH",
            "SYSTEMROOT",
            "WINDIR",
            "HOME",
            "USERPROFILE",
            "TEMP",
            "TMP",
            "LANG",
            "CUDA_VISIBLE_DEVICES",
            "LOCALAPPDATA",
            "APPDATA",
        }
    }
    env["HF_HUB_OFFLINE"] = "1"
    try:
        with gate:
            return subprocess.run(
                [exe, "-m", model, *args],
                input=raw,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                timeout=80,
                check=True,
                env=env,
                cwd=Path(exe).parent,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            ).stdout
    except (OSError, subprocess.SubprocessError) as exc:
        raise HTTPException(
            422, f"Local {engine} failed. Check the executable and model."
        ) from exc


def wav(raw, rate):
    output = io.BytesIO()
    with wave.open(output, "wb") as file:
        file.setparams((1, 2, rate, 0, "NONE", "NONE"))
        file.writeframes(raw)
    return output.getvalue()


def transcribe(raw):
    data = execute("WHISPER", wav(raw, 16000), "-f", "-", "-nt", "-np", "-l", "auto")
    return " ".join(data.decode("utf8").split())[:1600]


def synthesize(text, speed):
    config = configured("PIPER")
    if not config:
        raise HTTPException(422, "Piper is unavailable.")
    try:
        rate = int(
            json.loads(Path(config[1] + ".json").read_text(encoding="utf-8"))["audio"][
                "sample_rate"
            ]
        )
        if not 8000 <= rate <= 96000:
            raise ValueError()
    except (KeyError, ValueError, OSError, TypeError) as exc:
        raise HTTPException(
            422, "Piper requires its matching .onnx.json voice config."
        ) from exc
    data = execute(
        "PIPER",
        (" ".join(text.split()) + "\n").encode(),
        "--output-raw",
        "--length-scale",
        str(145 / speed),
    )
    if not data or len(data) % 2:
        raise HTTPException(422, "Expected Piper PCM16 output.")
    return wav(data, rate)


def pronounce(text, entries):
    aliases = {k.casefold(): v for k, v in entries.items()}
    return re.sub(r"\b[\w-]+\b", lambda m: aliases.get(m[0].casefold(), m[0]), text)[
        :1600
    ]
