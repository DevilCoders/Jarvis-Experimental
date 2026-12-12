"""Local only. Never write microphone or response data to disk."""

import ctypes as c
import io
import json
import threading
import wave
from pathlib import Path

import espeakng_loader
import vosk

from ..providers.rule_based import normalize, without_name

MODELS = Path(__file__).resolve().parents[2] / ".cache" / "assets"
VOICES = ["en-us", "en", "en-us+m3", "en-us+f3", "es", "de", "fr", "it", "hi"]
vosk.SetLogLevel(-1)


def languages() -> list[str]:
    return sorted(
        p.name[6:] for p in MODELS.glob("model-*") if (p / "am/final.mdl").is_file()
    )


class Recognizer:
    def __init__(self):
        self.lock = threading.Lock()
        self.language = None
        self.model = None

    def transcribe(self, audio: bytes, language: str, phrases: list[str]) -> str:
        if language not in languages():
            raise ValueError("Install a local Vosk model for this language.")
        with self.lock:
            if language != self.language:
                try:
                    self.model = vosk.Model(str(MODELS / f"model-{language}"))
                except Exception as exc:
                    raise ValueError("Invalid local speech model") from exc
                self.language = language
            # Dynamic grammar is supported by small Vosk models with a lookahead graph.
            # Accept a constrained hypothesis only if the whole phrase is registered.
            graph = MODELS / f"model-{language}" / "graph/HCLr.fst"
            if graph.exists() and phrases and len(phrases) <= 1500:
                known = {normalize(p) for p in phrases}
                vocabulary = sorted(
                    known
                    | {"jarvis " + p for p in known if "jarvis" not in p}
                    | {"jarvis", "[unk]"}
                )
                constrained = vosk.KaldiRecognizer(
                    self.model, 16000, json.dumps(vocabulary)
                )
                # Small acoustic differences (including between OS voice builds)
                # can put an incomplete phrase just ahead of a complete command.
                constrained.SetMaxAlternatives(5)
                constrained.AcceptWaveform(audio)
                candidates = json.loads(constrained.FinalResult())["alternatives"]
                if candidates and "[unk]" not in candidates[0]["text"]:
                    best = candidates[0].get("confidence", 0)
                    for candidate in candidates:
                        text = candidate["text"]
                        if best - candidate.get("confidence", 0) > 1.0:
                            break
                        if "[unk]" not in text and (
                            text in known or without_name(text) in known
                        ):
                            return text
            decoder = vosk.KaldiRecognizer(self.model, 16000)
            decoder.AcceptWaveform(audio)
            return json.loads(decoder.FinalResult())["text"]


class Synthesizer:
    # eSpeak has process-global state. Serialize setup and synchronous callbacks.
    lock = threading.Lock()
    callback = c.CFUNCTYPE(c.c_int, c.POINTER(c.c_short), c.c_int, c.c_void_p)

    def __init__(self):
        self.lib = c.CDLL(espeakng_loader.get_library_path())
        path = str(Path(espeakng_loader.get_data_path()).parent).encode()
        self.rate = self.lib.espeak_Initialize(2, 0, path, 0x8000)
        if self.rate <= 0:
            raise RuntimeError("Could not start eSpeak NG")

    def render(self, text: str, voice: str, speed: int) -> bytes:
        if voice not in VOICES:
            raise ValueError("Voice is unavailable")
        chunks = []

        @self.callback
        def collect(samples, length, _):
            if samples and length:
                chunks.append(c.string_at(samples, length * 2))
            return 0

        with self.lock:
            if self.lib.espeak_SetVoiceByName(voice.encode()):
                raise ValueError("Voice is unavailable")
            self.lib.espeak_SetParameter(1, speed, 0)
            self.lib.espeak_SetSynthCallback(collect)
            raw = "".join(ch for ch in text if ch.isprintable()).encode("utf-8")
            # UTF-8 plain text, no SSML or embedded speech control commands.
            result = self.lib.espeak_Synth(raw, len(raw) + 1, 0, 1, 0, 1, None, None)
            self.lib.espeak_SetSynthCallback(None)
            if result or not chunks:
                raise ValueError("No audio produced")
        stream = io.BytesIO()
        with wave.open(stream, "wb") as wav:
            wav.setparams((1, 2, self.rate, 0, "NONE", "NONE"))
            wav.writeframes(b"".join(chunks))
        return stream.getvalue()
