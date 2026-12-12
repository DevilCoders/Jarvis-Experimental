from abc import ABC, abstractmethod
from typing import NotRequired, TypedDict


class Reply(TypedDict):
    response: str
    action: str | None
    match: str | None
    method: str
    score: float
    output_tokens: NotRequired[int]
    options_applied: NotRequired[bool]


class AssistantProvider(ABC):
    @abstractmethod
    async def generate_response(self, query: str, context: dict) -> Reply:
        """Return plain text and an optional registered action identifier."""
