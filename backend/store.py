import json
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .providers.rule_based import Answer, Rule, normalize, without_name
from .speech.audio import VOICES
from .workflows import Workflow


class Limits(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool = False
    samples: int = Field(default=5, ge=2, le=30)
    cpu: int = Field(default=95, ge=1, le=100)
    ram: int = Field(default=90, ge=1, le=100)
    gpu: int = Field(default=98, ge=1, le=100)
    vram: int = Field(default=95, ge=1, le=100)
    disk: int = Field(default=90, ge=1, le=100)
    temp: int = Field(default=85, ge=1, le=130)


class Settings(BaseModel):
    alerts: Limits = Field(default_factory=Limits)
    model_config = ConfigDict(extra="forbid")
    theme: Literal["Ice", "Aurora", "Solar", "Violet"] = "Ice"
    voice: str = "en-us"
    recognition: Literal["vosk", "whisper"] = "vosk"
    synthesis: Literal["espeak", "piper"] = "espeak"
    wake_phrase: str = Field(
        default="jarvis", pattern=r"^[a-zA-Z]+( [a-zA-Z]+){0,3}$", max_length=40
    )
    pronunciation: dict[str, str] = Field(default_factory=dict, max_length=100)

    @field_validator("pronunciation")
    @classmethod
    def pronunciation_limits(cls, entries):
        if any(
            not key
            or len(key) > 40
            or not value.strip()
            or len(value) > 80
            or not value.isprintable()
            for key, value in entries.items()
        ):
            raise ValueError("Check pronunciation spelling and lengths.")
        return entries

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


class Node(BaseModel):
    model_config = ConfigDict(extra="forbid")
    workflow: str = Field(max_length=80)
    repeat: int = Field(default=1, ge=1, le=5)
    retries: int = Field(default=0, ge=0, le=2)
    parallel: bool = False
    approval: bool = False
    condition: Literal["always", "cpu", "ram"] = "always"
    threshold: int = Field(default=80, ge=1, le=100)


class Pipeline(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    name: str = Field(min_length=1, max_length=60)
    nodes: list[Node] = Field(min_length=1, max_length=12)
    trigger: Literal["manual", "cpu", "ram", "startup"] = "manual"
    threshold: int = Field(default=80, ge=1, le=100)
    enabled: bool = True


class Database(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rules: list[Rule] = Field(max_length=1000)
    settings: Settings = Field(default_factory=Settings)

    pipelines: list[Pipeline] = Field(default_factory=list, max_length=30)
    workflows: list[Workflow] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def check_workflows(self):
        names = {
            without_name(normalize(p)) for rule in self.rules for p in rule.patterns
        }
        ids = set()
        by_id = {r.id: r for r in self.rules}
        for flow in self.workflows:
            if flow.trigger in names or flow.id in ids:
                raise ValueError(f"Duplicate workflow or query trigger: {flow.trigger}")
            ids.add(flow.id)
            names.add(flow.trigger)
            length = 0
            for key in flow.steps:
                rule = by_id.get(key)
                if not rule or rule.action not in (None, "get_system_info"):
                    raise ValueError(
                        f"Edit workflow '{flow.name}' first. Use existing read-only steps."
                    )
                length += max(map(len, rule.responses)) + 1
            if length > 1200:
                raise ValueError(
                    f"Shorten the replies in '{flow.name}' to 1200 characters total"
                )
        if len({p.id for p in self.pipelines}) != len(self.pipelines):
            raise ValueError("Duplicate pipeline IDs")
        for plan in self.pipelines:
            if any(node.workflow not in ids for node in plan.nodes):
                raise ValueError(
                    f"Edit pipeline '{plan.name}' first. It needs all linked workflows."
                )
        return self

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
            db.execute(
                "CREATE TABLE IF NOT EXISTS schedule (id TEXT PRIMARY KEY, last_slot TEXT NOT NULL)"
            )
            defaults = json.loads(
                Path(__file__).with_name("defaults.json").read_text(encoding="utf-8")
            )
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

    def claim_due(self, now: datetime) -> tuple[Workflow, list[Rule]] | None:
        """Reserve one workflow per local time slot, even across restarts or tabs."""
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            config = Database.model_validate_json(
                db.execute("SELECT payload FROM config WHERE id=1").fetchone()[0]
            )
            enabled = {r.id for r in config.rules if r.enabled}
            for flow in config.workflows:
                if not flow.due(now) or not enabled.issuperset(flow.steps):
                    continue
                cursor = db.execute(
                    "INSERT INTO schedule VALUES (?, ?) ON CONFLICT(id) DO UPDATE "
                    "SET last_slot=excluded.last_slot WHERE last_slot != excluded.last_slot",
                    (flow.id, now.strftime("%Y-%m-%d %H:%M")),
                )
                if cursor.rowcount:
                    return flow, config.rules
        return None
