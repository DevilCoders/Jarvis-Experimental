"""Persist only client-encrypted data. Compare revisions to avoid lost updates."""

import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field


class Envelope(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: Literal[1]
    revision: int = Field(ge=0, le=2**53 - 1)
    salt: str = Field(pattern=r"^[a-f0-9]{32}$")
    nonce: str = Field(pattern=r"^[a-f0-9]{24}$")
    ciphertext: str = Field(
        min_length=24, max_length=3_900_000, pattern=r"^[A-Za-z0-9+/]+={0,2}$"
    )


def routes(path: Path):
    router = APIRouter()
    with closing(sqlite3.connect(path)) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS vault(id INTEGER PRIMARY KEY, payload TEXT NOT NULL)"
        )

    @router.get("/api/vault")
    def fetch():
        with closing(sqlite3.connect(path)) as db:
            row = db.execute("SELECT payload FROM vault WHERE id=1").fetchone()
        return Envelope.model_validate_json(row[0]) if row else None

    @router.post("/api/vault")
    def commit(envelope: Envelope):
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT payload FROM vault WHERE id=1").fetchone()
            rev = Envelope.model_validate_json(row[0]).revision if row else 0
            if rev != envelope.revision:
                raise HTTPException(
                    409, "Vault changed in another window. Lock and reopen it."
                )
            envelope.revision = rev + 1
            db.execute(
                "INSERT OR REPLACE INTO vault VALUES(1,?)",
                (envelope.model_dump_json(),),
            )
            return envelope.revision

    return router
