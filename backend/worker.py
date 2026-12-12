"""Opt-in deployment and WebAssembly worker. No shell, model or project access."""

import hashlib
import json
import os
import re
import secrets
import sqlite3
import time
from base64 import b64decode
from contextlib import closing
from html.parser import HTMLParser
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, model_validator

from . import plugin_vm
from .extensions import Envelope, Package
from .projects import NAME

Site = Annotated[str, Field(pattern=NAME)]
Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
Asset = Annotated[
    str, Field(pattern=r"^[A-Za-z0-9_][A-Za-z0-9_-]{0,80}\.(html|css|js)$")
]


def digest(value):
    return hashlib.sha256(
        json.dumps(
            value, ensure_ascii=False, sort_keys=True, separators=(",", ":")
        ).encode()
    ).hexdigest()


class Links(HTMLParser):
    def __init__(self, assets):
        super().__init__()
        self.assets = assets

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "script" or (tag == "link" and attributes.get("rel") == "stylesheet"):
            raw = attributes.get("src" if tag == "script" else "href")
            if raw:
                path = urlsplit(raw)
                if (
                    path.scheme
                    or path.netloc
                    or path.path.removeprefix("./") not in self.assets
                ):
                    raise ValueError("Missing or external script or stylesheet")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Target(Strict):
    site: Site


class Bundle(Target):
    files: dict[Asset, str] = Field(min_length=1, max_length=32)

    @model_validator(mode="after")
    def check(self):
        if not self.files.get("index.html", "").strip() or len(
            {p.lower() for p in self.files}
        ) != len(self.files):
            raise ValueError("Missing index or ambiguous filenames")
        size = 0
        for path, body in self.files.items():
            n = len(body.encode())
            size += n
            if "\0" in body or n > 300000 or size > 1000000:
                raise ValueError("Site too large")
            if path.endswith(".html"):
                parser = Links(self.files)
                parser.feed(body)
                parser.close()
        return self

    @property
    def revision(self):
        return digest(self.files)


class Switch(Target):
    expected: Digest | None
    revision: Digest | None


class Job(Strict):
    pack: Envelope
    text: str = Field(max_length=8192)


def worker_app(root: Path, token: str, publishers: set[str]):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{32,128}", token):
        raise ValueError(
            "Set JARVIS_WORKER_TOKEN to a random URL-safe token of at least 32 characters."
        )
    root.mkdir(exist_ok=True, parents=True)
    file = root / "releases.db"
    with closing(sqlite3.connect(file)) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS builds(site TEXT,revision TEXT,body TEXT,stamp INTEGER,PRIMARY KEY(site,revision))"
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS sites(site TEXT PRIMARY KEY,active TEXT,previous TEXT)"
        )

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def protect(request: Request, call_next):
        if request.method != "GET" or not request.url.path.startswith("/sites/"):
            provided = request.headers.get("authorization", "")
            if not secrets.compare_digest(
                provided.encode(), ("Bearer " + token).encode()
            ):
                return Response(status_code=401)
            length = request.headers.get("content-length", "")
            if (
                not length.isdecimal()
                or len(length) > 8
                or int(length) > 3500000
                or "transfer-encoding" in request.headers
            ):
                return Response(status_code=413)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'; sandbox allow-scripts"
        )
        return response

    def head(db, site):
        return db.execute(
            "SELECT active,previous FROM sites WHERE site=?", (site,)
        ).fetchone() or (None, None)

    @app.post("/v1/status")
    def status(target: Target):
        with closing(sqlite3.connect(file)) as db:
            active, previous = head(db, target.site)
        return {
            "active": active,
            "previous": previous,
            "version": 1,
            "publishers": sorted(publishers),
        }

    @app.post("/v1/stage")
    def stage(bundle: Bundle):
        revision = bundle.revision
        with closing(sqlite3.connect(file)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if (
                not db.execute(
                    "SELECT 1 FROM builds WHERE site=?", (bundle.site,)
                ).fetchone()
                and db.execute("SELECT count(DISTINCT site) FROM builds").fetchone()[0]
                >= 64
            ):
                raise HTTPException(409, "Site limit reached.")
            db.execute(
                "INSERT OR REPLACE INTO builds VALUES(?,?,?,?)",
                (
                    bundle.site,
                    revision,
                    json.dumps(bundle.files, ensure_ascii=False),
                    time.time_ns(),
                ),
            )
            # Keep five latest builds plus both sides of the active switch.
            active, previous = head(db, bundle.site)
            db.execute(
                "DELETE FROM builds WHERE site=? AND revision NOT IN (?,?) AND revision NOT IN (SELECT revision FROM builds WHERE site=? ORDER BY stamp DESC LIMIT 5)",
                (bundle.site, active or "", previous or "", bundle.site),
            )
        return {"revision": revision}

    @app.post("/v1/switch")
    def switch(change: Switch):
        with closing(sqlite3.connect(file)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            current, _ = head(db, change.site)
            if current != change.expected:
                raise HTTPException(409, "Active revision changed.")
            if change.revision:
                row = db.execute(
                    "SELECT body FROM builds WHERE site=? AND revision=?",
                    (change.site, change.revision),
                ).fetchone()
                if not row or digest(json.loads(row[0])) != change.revision:
                    raise HTTPException(409, "Build unavailable.")
            if current != change.revision:
                db.execute(
                    "INSERT OR REPLACE INTO sites VALUES(?,?,?)",
                    (change.site, change.revision, current),
                )
        return {"active": change.revision}

    @app.get("/sites/{site}/{asset}")
    def serve(site: Site, asset: Asset):
        with closing(sqlite3.connect(file)) as db:
            row = db.execute(
                "SELECT body,revision FROM builds JOIN sites USING(site) WHERE site=? AND active=revision",
                (site,),
            ).fetchone()
        if not row:
            raise HTTPException(404)
        body = json.loads(row[0]).get(asset)
        if body is None:
            raise HTTPException(404)
        mime = {".html": "text/html", ".css": "text/css", ".js": "text/javascript"}[
            Path(asset).suffix
        ]
        return Response(body, media_type=mime, headers={"X-Jarvis-Revision": row[1]})

    @app.post("/v1/transform")
    def transform(job: Job):
        details = job.pack.verify()
        if details["fingerprint"] not in publishers or not details["executable"]:
            raise HTTPException(403, "Publisher not trusted on this worker.")
        module = Package.model_validate_json(b64decode(job.pack.payload)).module
        return {"text": plugin_vm.execute(module, job.text)}

    return app


def serve(port: int):
    import socket

    import uvicorn

    root = Path(
        os.environ.get("JARVIS_WORKER_DATA", str(Path.home() / ".jarvis-worker"))
    )
    publishers = {
        s.strip()
        for s in os.getenv("JARVIS_WORKER_PUBLISHERS", "").split(",")
        if s.strip()
    }
    if not all(re.fullmatch("[a-f0-9]{64}", s) for s in publishers):
        raise ValueError("Check JARVIS_WORKER_PUBLISHERS fingerprints")
    app = worker_app(root, os.getenv("JARVIS_WORKER_TOKEN", ""), publishers)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", port))
        sock.listen()
        print(f"READY http://127.0.0.1:{sock.getsockname()[1]}", flush=True)
        uvicorn.Server(
            uvicorn.Config(app, access_log=False, timeout_graceful_shutdown=5)
        ).run(sockets=[sock])
