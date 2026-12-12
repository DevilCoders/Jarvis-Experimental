import json
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .providers.rule_based import Answer, Rule
from .speech.audio import VOICES


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    voice: str = "en-us"
    language: str = Field(default="en-us", pattern="^[a-zA-Z0-9_-]{1,50}$")
    speed: int = Field(default=145, ge=90, le=300)
    volume: float = Field(default=0.8, ge=0, le=1)
    threshold: float = Field(default=0.018, ge=0.002, le=0.15)
    gain: float = Field(default=1, ge=0.5, le=4)
    silence: int = Field(default=800, ge=300, le=2000)
    mode: Literal["continuous", "wake"] = "continuous"
    speech: bool = True
    debug: bool = False
    fallback: Answer = (
        "That command is not currently registered. You can add it to my query database."
    )

    @field_validator("voice")
    @classmethod
    def known(cls, voice):
        if voice not in VOICES:
            raise ValueError("Unknown voice")
        return voice


class Database(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rules: list[Rule] = Field(max_length=1000)
    settings: Settings = Field(default_factory=Settings)

    @field_validator("rules")
    @classmethod
    def unique(cls, rules):
        if len({r.id for r in rules}) != len(rules):
            raise ValueError("Duplicate query IDs")
        return rules


class Store:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY, payload TEXT NOT NULL)"
            )
            defaults = json.loads(Path(__file__).with_name("defaults.json").read_text(encoding="utf-8"))
            db.execute(
                "INSERT OR IGNORE INTO config VALUES(1, ?)",
                (Database(rules=defaults).model_dump_json(),),
            )

    def load(self) -> Database:
        with closing(sqlite3.connect(self.path)) as db, db:
            return Database.model_validate_json(
                db.execute("SELECT payload FROM config WHERE id=1").fetchone()[0]
            )

    def save(self, data: Database):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "UPDATE config SET payload=? WHERE id=1", (data.model_dump_json(),)
            )
