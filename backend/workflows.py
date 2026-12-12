"""Read-only workflows compose registered answers, without dispatching actions."""

import random
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .providers.base import Reply
from .providers.rule_based import Rule, expand, normalize


class Workflow(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    name: str = Field(min_length=1, max_length=50)
    steps: list[Annotated[str, Field(max_length=80)]] = Field(
        min_length=1, max_length=8
    )
    daily: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    days: list[Annotated[int, Field(strict=True, ge=0, le=6)]] = Field(
        default_factory=lambda: list(range(7)), min_length=1, max_length=7
    )
    schedule_paused: bool = False

    @field_validator("days")
    @classmethod
    def unique_days(cls, days):
        if len(set(days)) != len(days):
            raise ValueError("Choose each day only once")
        return sorted(days)

    def due(self, now: datetime) -> bool:
        return (
            not self.schedule_paused
            and now.weekday() in self.days
            and self.daily == now.strftime("%H:%M")
        )

    @field_validator("name")
    @classmethod
    def has_words(cls, value):
        if not normalize(value):
            raise ValueError("Give your workflow a spoken name")
        return value

    @property
    def trigger(self) -> str:
        return "run " + normalize(self.name)

    def brief(self, rules: list[Rule], variables: dict) -> Reply:
        by_id = {
            r.id: r
            for r in rules
            if r.enabled and r.action in (None, "get_system_info")
        }
        # Never execute even the system-info action. Only interpolate text.
        if not all(key in by_id for key in self.steps):
            return Reply(
                response="A briefing step is unavailable. Check Custom Workflows.",
                match=self.id,
                action=None,
                method="unavailable",
                score=0,
            )
        lines = [
            expand(random.choice(by_id[key].responses), variables) for key in self.steps
        ]
        return Reply(
            response=" ".join(lines),
            match=self.id,
            action=None,
            method="workflow",
            score=1,
        )
