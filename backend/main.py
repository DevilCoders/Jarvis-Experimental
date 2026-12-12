import argparse
import asyncio
import logging
import os
import secrets
import socket
import time
from collections import deque
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Literal

import httpx
import psutil
import uvicorn
from fastapi import (
    FastAPI,
    HTTPException,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.concurrency import run_in_threadpool
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import deploy, extensions, fleet, home, projects, research, scratch, vault
from .providers.base import AssistantProvider
from .providers.custom_api import Provider, ProviderError, installed_models
from .providers.hub import AIHub, Ask, Selection
from .providers.rule_based import RuleBasedProvider, normalize
from .speech import engines
from .speech.audio import VOICES, Recognizer, Synthesizer, languages
from .store import Database, Store
from .system import ACTIONS, metrics, variables

ROOT = Path(__file__).resolve().parents[1]
log = logging.getLogger("uvicorn.error")


class Message(BaseModel):
    text: str = Field(min_length=1, max_length=1600)


class Query(Message):
    source: Literal["local", "typed", "voice"] = "local"
    provider: Provider | None = None


def create_app(
    folder: Path,
    origin: str,
    provider: AssistantProvider | None = None,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
):
    store = Store(folder / "jarvis.db")
    hub = AIHub(store.path, transport)
    token = os.environ.get("JARVIS_SESSION")
    engine = provider or RuleBasedProvider()
    recognizer = Recognizer()

    @asynccontextmanager
    async def lifespan(app):
        try:
            app.state.synth = Synthesizer()
        except (OSError, RuntimeError):
            log.exception("Speech synthesis unavailable")
            app.state.synth = None
        watch = asyncio.create_task(operations.watch())
        print(f"READY {origin}", flush=True)
        try:
            yield
        finally:
            watch.cancel()
            await asyncio.gather(watch, return_exceptions=True)
            await hub.private.close()

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    host = origin.split("://")[1]
    registry = extensions.Registry(store.path)
    app.include_router(registry.router)
    operations = deploy.Coordinator(folder, hub.private_only, registry, transport)
    app.include_router(operations.router)
    app.include_router(vault.routes(store.path))
    app.include_router(projects.routes(folder))
    app.include_router(home.routes(hub.private_only, transport))
    app.include_router(fleet.routes(folder, hub.private_only, transport))
    app.post("/api/research/ocr")(research.extract)
    app.post("/api/scratch")(scratch.evaluate)

    @app.exception_handler(RequestValidationError)
    async def validation(request: Request, exc: RequestValidationError):
        if request.url.path.startswith("/api/ai/"):
            return JSONResponse(
                status_code=422,
                content={
                    "detail": "Invalid provider settings or input. Check the URL, model, key and message length."
                },
            )
        return await request_validation_exception_handler(request, exc)

    @app.exception_handler(ProviderError)
    async def provider_error(request: Request, exc: ProviderError):
        return JSONResponse(status_code=502, content={"detail": str(exc)})

    events = deque(maxlen=250)

    @app.get("/api/audit")
    async def activity():
        return list(events)

    @app.post("/api/audit/clear")
    async def clear_events():
        events.clear()
        return []

    @app.middleware("http")
    async def protect(request: Request, call_next):
        h = request.headers
        if h.get("host") != host or h.get("origin", origin) != origin:
            return Response(status_code=403)
        if request.url.path.startswith("/api/"):
            if h.get("x-jarvis") != "1" or (
                token
                and not secrets.compare_digest(
                    h.get("x-jarvis-session", "").encode(), token.encode()
                )
            ):
                return Response(status_code=403)
            if request.method in {"POST", "PUT"} and "content-length" not in h:
                return Response(status_code=411)
            limit = 300_000 if request.url.path.startswith("/api/ai/") else 4_000_000
            if int(h.get("content-length", 0)) > limit:
                return Response(status_code=413)
        start = time.monotonic()
        response = await call_next(request)
        route = getattr(request.scope.get("route"), "path", "")
        if (
            route.startswith("/api/")
            and not route.startswith("/api/audit")
            and route not in {"/api/init", "/api/schedule", "/api/fleet"}
        ):
            events.appendleft(
                {
                    "operation": route.removeprefix("/api/"),
                    "method": request.method,
                    "at": int(time.time() * 1000),
                    "status": response.status_code,
                    "ms": round((time.monotonic() - start) * 1000),
                }
            )
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            f"connect-src 'self' ws://{host}; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
        )
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    def sample():
        try:
            disk = psutil.disk_usage(str(folder)).percent
        except OSError:
            disk = None
        return metrics() | {"disk": disk}

    @app.get("/api/init")
    def init():
        return {
            "config": store.load(),
            "ai": hub.public(),
            "actions": ACTIONS,
            "languages": languages(),
            "voices": VOICES,
            "engines": engines.engines(),
            "metrics": sample(),
        }

    @app.put("/api/config")
    def update(config: Database):
        if config.settings.language not in languages():
            raise HTTPException(422, "Install the selected speech model first.")
        store.save(config)
        return config

    @app.post("/api/ai/settings")
    async def configure(selection: Selection):
        result = hub.save(selection)
        await hub.private.close()
        return result

    @app.get("/api/ai/models")
    async def models():
        if hub.config.active == "private":
            raise ProviderError(
                "Ollama discovery is disabled while private mode is active."
            )
        return await installed_models(transport)

    async def infer(request: Request, message: Ask):
        # FastAPI has already consumed the complete JSON request body. Wait for
        # disconnect concurrently so Stop also cancels a blocked runtime read.
        async def disconnected():
            while (await request.receive())["type"] != "http.disconnect":
                pass

        task = asyncio.create_task(hub.ask(message))
        monitor = asyncio.create_task(disconnected())
        try:
            await asyncio.wait({task, monitor}, return_when=asyncio.FIRST_COMPLETED)
            if monitor.done():
                raise HTTPException(499, "Request cancelled.")
            return await task
        finally:
            task.cancel()
            monitor.cancel()
            await asyncio.gather(task, monitor, return_exceptions=True)

    @app.post("/api/ai/ask")
    async def ask(request: Request, message: Ask):
        return await infer(request, message)

    @app.post("/api/query")
    async def query(message: Query, request: Request):
        selection = hub.config
        config = store.load()
        context = {
            "rules": config.rules,
            "fallback": config.settings.fallback,
            "variables": variables(await run_in_threadpool(metrics)),
        }
        command = normalize(message.text).removeprefix("jarvis ")
        for flow in config.workflows:
            if command == flow.trigger:
                return flow.brief(config.rules, context["variables"])
        answer = await engine.generate_response(message.text, context)
        if answer["method"] == "fallback" and answer["action"] is None:
            hit = (await run_in_threadpool(registry.commands)).get(command)
            if hit:
                return {
                    "method": "plugin",
                    "action": None,
                    "response": hit[1],
                    "match": hit[0],
                    "score": 1,
                }
        route = hub.config.routing
        if (
            answer["method"] == "fallback"
            and answer["action"] is None
            and hub.config is selection
            and message.provider == selection.active
            and (
                (message.source == "typed" and route != "off")
                or (message.source == "voice" and route == "voice")
            )
        ):
            try:
                return await infer(
                    request, Ask(provider=hub.config.active, text=message.text)
                )
            except ProviderError as exc:
                return {**answer, "notice": str(exc)}
        if answer["action"] is not None and answer["action"] not in ACTIONS:
            raise HTTPException(422, "Unknown action")
        log.info(
            '{"event":"match","method":"%s","score":%s}',
            answer["method"],
            answer["score"],
        )
        return answer

    @app.post("/api/schedule")
    def schedule():
        due = store.claim_due(datetime.now())
        if due is None:
            return None
        flow, rules = due
        return {"name": flow.name, "reply": flow.brief(rules, variables(metrics()))}

    @app.post("/api/speech")
    def speech(message: Message):
        settings = store.load().settings
        text = engines.pronounce(message.text, settings.pronunciation)
        if settings.synthesis == "piper":
            return Response(
                engines.synthesize(text, settings.speed), media_type="audio/wav"
            )
        if not app.state.synth:
            raise HTTPException(503, "Speech synthesis unavailable")
        try:
            wav = app.state.synth.render(text, settings.voice, settings.speed)
            return Response(wav, media_type="audio/wav")
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    @app.post("/api/recognize")
    async def recognize(request: Request):
        raw = await request.body()
        if not 0 < len(raw) <= 32_000 * 21 or len(raw) % 2:
            raise HTTPException(422, "Expected mono PCM16, maximum 21 seconds.")
        try:
            config = store.load()
            phrases = [p for r in config.rules if r.enabled for p in r.patterns]
            if config.settings.recognition == "whisper":
                return {"text": await run_in_threadpool(engines.transcribe, raw)}
            phrases.extend(await run_in_threadpool(registry.commands))
            phrases.extend(flow.trigger for flow in config.workflows)
            prefix = config.settings.wake_phrase.lower()
            if prefix != "jarvis":
                phrases += [
                    prefix + " " + p for p in phrases if "jarvis" not in p.lower()
                ]
            text = await run_in_threadpool(
                recognizer.transcribe, raw, config.settings.language, phrases
            )
        except (ValueError, RuntimeError) as exc:
            raise HTTPException(422, "Check the selected local speech model.") from exc
        return {"text": text}

    @app.websocket("/api/live")
    async def live(ws: WebSocket):
        if ws.headers.get("host") != host or ws.headers.get("origin") != origin:
            await ws.close()
            return
        await ws.accept()
        try:
            while True:
                await ws.receive_text()
                await ws.send_json(await run_in_threadpool(sample))
        except WebSocketDisconnect:
            pass

    if (ROOT / "dist/index.html").exists():
        app.mount("/", StaticFiles(directory=ROOT / "dist", html=True))
    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=3210)
    parser.add_argument(
        "--worker",
        action="store_true",
        help="Serve the isolated worker API and published sites on loopback.",
    )
    args = parser.parse_args()
    if args.worker:
        from .worker import serve

        return serve(args.port)
    data = Path(os.getenv("JARVIS_DATA", ROOT / ".data"))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", args.port))
        origin = f"http://127.0.0.1:{sock.getsockname()[1]}"
        server = uvicorn.Server(
            uvicorn.Config(
                create_app(data, origin), access_log=False, timeout_graceful_shutdown=3
            )
        )
        server.run(sockets=[sock])


if __name__ == "__main__":
    main()
