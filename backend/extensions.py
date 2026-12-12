"""Signed phrase packs and WebAssembly plugins. The signature covers the exact bytes of the offline manifest."""

import hashlib
import sqlite3
from base64 import b64decode
from contextlib import closing
from typing import Literal

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from . import plugin_vm
from .providers.rule_based import Answer, Phrase, normalize


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Command(Strict):
    phrase: Phrase
    reply: Answer


class Package(Strict):
    id: str = Field(pattern=r"^[a-z][a-z0-9._-]{1,63}$")
    name: str = Field(min_length=1, max_length=64)
    version: str = Field(pattern=r"^\d{1,5}\.\d{1,5}\.\d{1,5}$")
    description: str = Field(max_length=400)
    commands: list[Command] = Field(default_factory=list, max_length=30)
    module: str | None = Field(default=None, min_length=12, max_length=65536)

    @model_validator(mode="after")
    def has_function(self):
        if not self.commands and not self.module:
            raise ValueError()
        return self


class Envelope(Strict):
    payload: str = Field(max_length=100000)
    public_key: str = Field(max_length=48)
    signature: str = Field(max_length=92)

    def verify(self, *, validate=False):
        try:
            key = b64decode(self.public_key, validate=True)
            data = b64decode(self.payload, validate=True)
            Ed25519PublicKey.from_public_bytes(key).verify(
                b64decode(self.signature, validate=True), data
            )
            manifest = Package.model_validate_json(data)
            phrases = {normalize(pair.phrase) for pair in manifest.commands}
            if "" in phrases or len(phrases) != len(manifest.commands):
                raise ValueError()
            if validate and manifest.module:
                with plugin_vm.compile_module(manifest.module):
                    pass
            return manifest.model_dump(exclude={"module"}) | {
                "executable": bool(manifest.module),
                "digest": hashlib.sha256(key + data).hexdigest(),
                "fingerprint": hashlib.sha256(key).hexdigest(),
            }
        except (ValueError, InvalidSignature):
            raise HTTPException(422, "Invalid signature or unsupported manifest.")


class Invocation(Strict):
    id: str
    digest: str = Field(pattern=r"^[a-f0-9]{64}$")
    text: str = Field(max_length=8192)


class Change(Strict):
    id: str
    action: Literal["enable", "disable", "uninstall"]


class Registry:
    def __init__(self, path):
        self.path = path
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS plugins(id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, envelope TEXT NOT NULL, enabled INTEGER NOT NULL)"
            )
        self.router = APIRouter(prefix="/api/plugins")
        self.router.get("")(self.listing)
        self.router.post("/inspect")(self.review)
        self.router.post("/install")(self.install)
        self.router.post("/manage")(self.manage)
        self.router.post("/run")(self.run)

    def executable(self, request: Invocation):
        with closing(sqlite3.connect(self.path)) as db:
            row = db.execute(
                "SELECT fingerprint,envelope FROM plugins WHERE id=? AND enabled=1",
                (request.id,),
            ).fetchone()
        if not row:
            raise HTTPException(404, "Plugin is missing or disabled.")
        pack = Envelope.model_validate_json(row[1])
        info = pack.verify()
        if (
            not info["executable"]
            or info["id"] != request.id
            or info["fingerprint"] != row[0]
            or info["digest"] != request.digest
        ):
            raise HTTPException(409, "Reload and review this plugin first.")
        return pack

    def run(self, request: Invocation):
        pack = self.executable(request)
        module = Package.model_validate_json(b64decode(pack.payload)).module
        return {"text": plugin_vm.execute(module, request.text)}

    def listing(self):
        items = []
        with closing(sqlite3.connect(self.path)) as db:
            for uid, fp, record, enabled in db.execute(
                "SELECT id,fingerprint,envelope,enabled FROM plugins ORDER BY id"
            ):
                try:
                    manifest = Envelope.model_validate_json(record).verify()
                    if uid == manifest["id"] and fp == manifest["fingerprint"]:
                        items.append(manifest | {"enabled": bool(enabled)})
                except (ValueError, HTTPException):
                    continue
        return items

    def review(self, package: Envelope):
        return package.verify(validate=True)

    def install(self, package: Envelope, fingerprint: str):
        manifest = package.verify(validate=True)
        if fingerprint != manifest["fingerprint"]:
            raise HTTPException(409, "Verify this signing key first.")
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            prior = db.execute(
                "SELECT fingerprint FROM plugins WHERE id=?", (manifest["id"],)
            ).fetchone()
            if prior and prior[0] != fingerprint:
                raise HTTPException(
                    409, "This ID is already bound to another signing key."
                )
            if (
                not prior
                and db.execute("SELECT count(*) FROM plugins").fetchone()[0] >= 32
            ):
                raise HTTPException(409, "Remove a plugin before installing another.")
            db.execute(
                "INSERT OR REPLACE INTO plugins VALUES(?,?,?,1)",
                (manifest["id"], fingerprint, package.model_dump_json()),
            )
        return self.listing()

    def manage(self, change: Change):
        with closing(sqlite3.connect(self.path)) as db, db:
            if change.action == "uninstall":
                db.execute("DELETE FROM plugins WHERE id=?", (change.id,))
            else:
                db.execute(
                    "UPDATE plugins SET enabled=? WHERE id=?",
                    (change.action == "enable", change.id),
                )
        return self.listing()

    def commands(self):
        return {
            normalize(c["phrase"]): (item["name"], c["reply"])
            for item in self.listing()
            if item["enabled"]
            for c in item["commands"]
        }
