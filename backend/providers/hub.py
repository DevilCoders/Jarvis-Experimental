"""Profiles live outside query backups. Credentials only exist in this process."""

import os
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Literal

import httpx
from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

from .base import Reply
from .custom_api import (
    ANTHROPIC,
    CLOUD,
    LOCAL,
    OPENAI,
    CustomAPIProvider,
    Profile,
    Provider,
    ProviderError,
    Task,
)
from .local_model import LocalModelProvider

Routing = Literal["off", "typed", "voice"]
FIXED = {
    "codex": (OPENAI,),
    "claude": (ANTHROPIC,),
    "ollama": (LOCAL, CLOUD),
    "private": ("",),
}


def defaults() -> dict[Provider, Profile]:
    return {
        "codex": Profile(model="gpt-5.3-codex", endpoint=OPENAI),
        "claude": Profile(model="claude-sonnet-4-6", endpoint=ANTHROPIC),
        "ollama": Profile(model="llama3.2", endpoint=LOCAL),
        "custom": Profile(
            model="my-model", endpoint="http://127.0.0.1:8080/v1/chat/completions"
        ),
        "private": Profile(model="my-model", endpoint=""),
    }


class Selection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider: Provider
    profile: Profile
    routing: Routing
    key: SecretStr | None = None
    forget: bool = False

    @model_validator(mode="after")
    def validate_settings(self):
        check(self.provider, self.profile)
        if self.key:
            value = self.key.get_secret_value()
            if (
                self.forget
                or not 1 <= len(value) <= 4096
                or not value.isascii()
                or not value.isprintable()
                or " " in value
            ):
                raise ValueError("Invalid API key.")
            if self.provider == "private" or (
                self.provider == "ollama" and self.profile.endpoint == LOCAL
            ):
                raise ValueError("This provider does not accept credentials.")
        return self


def check(provider: Provider, profile: Profile):
    if provider in FIXED and (
        profile.endpoint not in FIXED[provider] or profile.protocol != "chat"
    ):
        raise ValueError("Invalid endpoint for this provider.")
    if provider == "custom" and not profile.endpoint:
        raise ValueError("Enter a custom endpoint.")


class Preferences(BaseModel):
    active: Provider = "codex"
    routing: Routing = "off"
    profiles: dict[Provider, Profile] = Field(default_factory=defaults)


class PastMessage(BaseModel):
    role: Literal["assistant", "user"]
    content: str = Field(min_length=1, max_length=32000)


class Sampling(BaseModel):
    model_config = ConfigDict(extra="forbid")
    temperature: float = Field(ge=0, le=2)
    top_p: float = Field(gt=0, le=1)
    max_tokens: int = Field(ge=1, le=65536)
    context: int = Field(ge=256, le=1048576)


class Experiment(BaseModel):
    model_config = ConfigDict(extra="forbid")
    alias: str = Field(
        min_length=1, max_length=100, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]*$"
    )
    options: Sampling | None = None


class Ask(BaseModel):
    experiment: Experiment | None = None

    @model_validator(mode="after")
    def offline(self):
        if self.experiment and self.provider != "private":
            raise ValueError("The inference lab only supports the private runtime.")
        return self

    provider: Provider
    target: Profile | None = None
    text: str = Field(min_length=1, max_length=32000)
    task: Task = "chat"
    history: list[PastMessage] = Field(default_factory=list, max_length=6)


class AIHub:
    def __init__(self, path: Path, transport: httpx.AsyncBaseTransport | None = None):
        self.transport = transport
        self.private = LocalModelProvider()
        self.private_only = os.getenv("JARVIS_PRIVATE_ONLY") == "1"
        # A configured (even broken) private runtime overrides every saved AI route.
        self.runtime_only = self.private_only or any(
            os.getenv("JARVIS_PRIVATE_" + key) for key in ("RUNTIME", "ARGS", "WEIGHTS")
        )
        self.keys: dict[Provider, str] = {}
        self.path = path
        self.config = Preferences()
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS ai(id INTEGER PRIMARY KEY, payload TEXT NOT NULL)"
            )
            row = db.execute("SELECT payload FROM ai WHERE id=1").fetchone()
            if row:
                self.config = Preferences.model_validate_json(row[0])
                self.config.profiles = {**defaults(), **self.config.profiles}
                for name, profile in self.config.profiles.items():
                    check(name, profile)
        if self.runtime_only and self.config.active != "private":
            self.config.active = "private"
            self.config.routing = "off"

    def credential(self, provider: Provider) -> tuple[str, str]:
        profile = self.config.profiles[provider]
        if provider in self.keys:
            return self.keys[provider], "session"
        variables = {"codex": "OPENAI_API_KEY", "claude": "ANTHROPIC_API_KEY"}
        if provider == "ollama" and profile.endpoint == CLOUD:
            variables["ollama"] = "OLLAMA_API_KEY"
        if provider == "custom" and os.getenv("JARVIS_CUSTOM_URL") == profile.endpoint:
            variables["custom"] = "JARVIS_CUSTOM_API_KEY"
        key = os.getenv(variables[provider], "") if provider in variables else ""
        return (key, "environment") if key else ("", "none")

    def public(self):
        return {
            **self.config.model_dump(),
            "private_only": self.private_only,
            "runtime_only": self.runtime_only,
            "runtime_configured": self.private.configured,
            "credentials": {
                name: self.credential(name)[1]
                for name in self.config.profiles
                if not self.runtime_only or name == "private"
            },
        }

    def save(self, data: Selection):
        name = data.provider
        if self.runtime_only and name != "private":
            raise ProviderError("Only your local inference runtime is allowed.")
        prior = self.config.profiles[name]
        updated = Preferences(
            active=name,
            routing=data.routing,
            profiles={**self.config.profiles, name: data.profile},
        )
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(
                "INSERT OR REPLACE INTO ai VALUES(1,?)", (updated.model_dump_json(),)
            )
        self.config = updated
        if data.forget or prior.endpoint != data.profile.endpoint:
            self.keys.pop(name, None)
        if data.key:
            self.keys[name] = data.key.get_secret_value()
        return self.public()

    async def ask(self, request: Ask) -> Reply:
        provider = request.provider
        if self.runtime_only and provider != "private":
            raise ProviderError("Only your local inference runtime is allowed.")
        if provider != self.config.active:
            raise ProviderError("Save the selected provider before sending a prompt.")
        profile = self.config.profiles[provider]
        if request.target is not None and request.target != profile:
            raise ProviderError(
                "Provider profile changed. Review the destination and try again."
            )
        key = self.credential(provider)[0]
        if not key and (provider in ("claude", "codex") or profile.endpoint == CLOUD):
            raise ProviderError(
                "API key required. Open AI providers and add a key for this session."
            )
        if provider == "private":
            engine = self.private
        else:
            engine = CustomAPIProvider(provider, profile, key, self.transport)
        return await engine.generate_response(
            request.text,
            {
                "task": request.task,
                "model": request.experiment.alias
                if request.experiment
                else profile.model,
                "options": request.experiment.options.model_dump()
                if request.experiment and request.experiment.options
                else None,
                "history": [item.model_dump() for item in request.history],
            },
        )
