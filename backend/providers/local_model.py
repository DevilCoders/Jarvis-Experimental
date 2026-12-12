"""Private inference over local pipes. No networking, model paths or shell inputs from the UI."""

import asyncio
import json
import os
import subprocess
from pathlib import Path

from .base import AssistantProvider, Reply
from .custom_api import INSTRUCTIONS, ProviderError


def runtime_command() -> list[str]:
    # scripts/private_ai.py maps private-ai/runtime.json to these variables.
    # Implement inference in the ignored runtime folder, never in the service.
    path = Path(os.environ.get("JARVIS_PRIVATE_RUNTIME", ""))
    if (
        not path.is_absolute()
        or not path.is_file()
        or path.suffix.lower() in {".cmd", ".bat"}
    ):
        raise ProviderError(
            "Set JARVIS_PRIVATE_RUNTIME to an absolute executable path and restart."
        )
    try:
        args = json.loads(os.getenv("JARVIS_PRIVATE_ARGS", "[]"))
    except ValueError:
        args = None
    if not isinstance(args, list) or not all(
        isinstance(a, str) and "\0" not in a for a in args
    ):
        raise ProviderError("JARVIS_PRIVATE_ARGS must be a JSON array of strings.")
    return [str(path), *args]


class LocalModelProvider(AssistantProvider):
    def __init__(self):
        self.lock = asyncio.Lock()
        self.process: asyncio.subprocess.Process | None = None

    @property
    def configured(self) -> bool:
        try:
            runtime_command()
            return True
        except ProviderError:
            return False

    async def close(self):
        process, self.process = self.process, None
        if process and process.returncode is None:
            if process.stdin:
                process.stdin.close()
            try:
                await asyncio.wait_for(process.wait(), timeout=1)
            except TimeoutError:
                if process.returncode is None:
                    process.kill()
                await process.wait()

    async def start(self):
        # Do not forward the service token, API keys, proxy settings or PyInstaller's
        # library paths to a third-party runtime.
        allowed = {
            "SYSTEMROOT",
            "WINDIR",
            "TEMP",
            "TMP",
            "HOME",
            "USERPROFILE",
            "PATH",
            "APPDATA",
            "LOCALAPPDATA",
            "LANG",
            "LC_ALL",
            "CUDA_VISIBLE_DEVICES",
            # Only the user-owned child should open this local file or directory.
            "JARVIS_PRIVATE_WEIGHTS",
        }
        env = {k: v for k, v in os.environ.items() if k.upper() in allowed}
        env.update(
            HF_HUB_OFFLINE="1",
            TRANSFORMERS_OFFLINE="1",
            HF_HUB_DISABLE_TELEMETRY="1",
            PYTHONIOENCODING="utf-8",
        )
        command = runtime_command()
        self.process = await asyncio.create_subprocess_exec(
            *command,
            env=env,
            cwd=Path(command[0]).parent,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            limit=1_000_000,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return self.process

    async def generate_response(self, query: str, context: dict) -> Reply:
        payload = {
            "version": 1,
            "model": context["model"],
            "task": context["task"],
            "instructions": INSTRUCTIONS[context["task"]],
            "messages": [*context["history"], {"role": "user", "content": query}],
        }
        if context.get("options"):
            payload["options"] = context["options"]
        async with self.lock:
            ok = False
            try:
                async with asyncio.timeout(180):
                    process = self.process
                    if not process or process.returncode is not None:
                        process = await self.start()
                    assert process.stdin and process.stdout
                    process.stdin.write(
                        json.dumps(payload, ensure_ascii=False).encode("utf-8") + b"\n"
                    )
                    await process.stdin.drain()
                    line = await process.stdout.readline()
                    data = json.loads(line)
                    text = data["response"]
                    if (
                        not isinstance(text, str)
                        or not text.strip()
                        or len(text) > 32000
                    ):
                        raise ValueError
                    ok = True
                    reply = Reply(
                        response=text.strip(),
                        method="private",
                        match=context["model"],
                        action=None,
                        score=0,
                    )
                    tokens = data.get("output_tokens")
                    if type(tokens) is int and 0 < tokens <= 1_000_000:
                        reply["output_tokens"] = tokens
                    if "options" in payload:
                        reply["options_applied"] = data.get("options_applied") is True
                    return reply
            except TimeoutError as exc:
                raise ProviderError(
                    "Private runtime timed out. No other provider was contacted."
                ) from exc
            except (
                OSError,
                ValueError,
                TypeError,
                KeyError,
                RecursionError,
                NotImplementedError,
            ) as exc:
                raise ProviderError(
                    "Private runtime failed. Check its executable and JSON lines protocol."
                ) from exc
            finally:
                if not ok:
                    await self.close()
