import random
import re
from difflib import SequenceMatcher
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from ..system import ACTIONS
from .base import AssistantProvider, Reply

Phrase = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
]
Answer = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200)
]


class Rule(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    enabled: bool = True
    patterns: list[Phrase] = Field(min_length=1, max_length=40)
    responses: list[Answer] = Field(min_length=1, max_length=40)
    category: str = Field(default="general", min_length=1, max_length=60)
    action: str | None = None
    priority: int = Field(default=0, ge=-100, le=100)
    mode: Literal["exact", "keyword", "fuzzy"] = "exact"

    @field_validator("action")
    @classmethod
    def allowed(cls, action):
        if action is not None and action not in ACTIONS:
            raise ValueError("Unregistered action")
        return action

    @field_validator("patterns")
    @classmethod
    def meaningful(cls, patterns):
        if not all(normalize(p) for p in patterns):
            raise ValueError("Trigger phrases must contain words")
        return patterns


def normalize(text: str) -> str:
    return " ".join(
        re.findall(r"\w+", text.casefold().replace("’", "").replace("'", ""))
    )


def without_name(text: str) -> str:
    return text.removeprefix("jarvis ").removesuffix(" jarvis").strip()


def rank(text: str, pattern: str, mode: str) -> tuple[float, str]:
    if text == pattern:
        return 1, "exact"
    text, pattern = without_name(text), without_name(pattern)
    if text == pattern:
        return 0.99, "addressed"
    if mode == "keyword" and set(pattern.split()) <= set(text.split()):
        return 0.9, "keyword"
    if mode == "fuzzy":
        score = SequenceMatcher(None, text, pattern).ratio()
        if score >= 0.8:
            return score, "fuzzy"
    return 0, "none"


def expand(template: str, variables: dict) -> str:
    return re.sub(r"{(\w+)}", lambda m: variables.get(m[1], m[0]), template)


class RuleBasedProvider(AssistantProvider):
    async def generate_response(self, query: str, context: dict) -> Reply:
        text = normalize(query)
        best = None
        found = None
        method = "fallback"
        for rule in context["rules"]:
            if not rule.enabled:
                continue
            for phrase in rule.patterns:
                score, kind = rank(text, normalize(phrase), rule.mode)
                key = (rule.priority, score, len(phrase))
                if score and (best is None or key > best):
                    best, found, method = key, rule, kind
        template = random.choice(found.responses) if found else context["fallback"]
        response = expand(template, context["variables"])
        return Reply(
            response=response,
            action=found.action if found else None,
            match=found.id if found else None,
            method=method,
            score=round(best[1], 3) if best else 0,
        )
