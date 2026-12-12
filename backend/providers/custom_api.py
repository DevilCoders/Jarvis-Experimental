"""Text-only inference over HTTP. Never dispatch provider-supplied actions."""

import asyncio
import json
from typing import Literal
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .base import AssistantProvider, Reply

Provider = Literal["codex", "claude", "ollama", "custom", "private"]
Task = Literal["chat", "code", "debug"]
LOCAL = "http://127.0.0.1:11434/api/chat"
CLOUD = "https://ollama.com/api/chat"
OPENAI = "https://api.openai.com/v1/responses"
ANTHROPIC = "https://api.anthropic.com/v1/messages"
INSTRUCTIONS = {
    "chat": "Answer the user clearly and concisely. You have no tools or access to the user's computer.",
    "code": "Write code for the user's request. Include an explanation and a way to test it. Do not claim to run code or read local files.",
    "debug": "Review only the supplied code or error. Explain the likely cause, propose a fix and suggest a regression test. You have no tool access.",
}


class ProviderError(Exception):
    """Only raise with a safe, fixed message suitable for the user."""


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    model: str = Field(min_length=1, max_length=160, pattern=r"^[^\s\x00-\x1f]+$")
    endpoint: str = Field(max_length=1024)
    protocol: Literal["chat", "simple"] = "chat"

    @field_validator("endpoint")
    @classmethod
    def endpoint_url(cls, value):
        if not value:
            return value  # The private runtime has no URL.
        url = urlsplit(value)
        if (
            not url.hostname
            or url.username is not None
            or url.password is not None
            or url.port == 0
            or any(c in value for c in ("?", "#", "\\"))
            or not value.isascii()
            or any(c.isspace() or ord(c) < 32 for c in value)
            or not (
                url.scheme == "https"
                or (
                    url.scheme == "http"
                    and url.hostname in ("127.0.0.1", "localhost", "::1")
                )
            )
        ):
            raise ValueError(
                "Use HTTPS or loopback HTTP without credentials or URL parameters."
            )
        return value


def request_parts(
    provider: Provider, profile: Profile, key: str, prompt: str, context: dict
):
    messages = [*context.get("history", []), {"role": "user", "content": prompt}]
    instructions = INSTRUCTIONS[context["task"]]
    headers = {"Accept": "application/json"}
    if provider == "claude":
        headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
        return headers, {
            "model": profile.model,
            "system": instructions,
            "messages": messages,
            "max_tokens": 4096,
        }
    if key:
        headers["Authorization"] = "Bearer " + key
    if provider == "codex":
        return headers, {
            "model": profile.model,
            "input": messages,
            "instructions": instructions,
            "store": False,
            "max_output_tokens": 4096,
        }
    if provider == "custom" and profile.protocol == "simple":
        return headers, {
            "model": profile.model,
            "query": prompt,
            "instructions": instructions,
            "history": messages[:-1],
        }
    return headers, {
        "model": profile.model,
        "messages": [{"role": "system", "content": instructions}, *messages],
        "stream": False,
    }


def extract_text(provider: Provider, protocol: str, data: dict) -> str:
    if provider == "codex":
        parts = [
            chunk["text"]
            for item in data["output"]
            if item.get("type") == "message"
            for chunk in item["content"]
            if chunk.get("type") == "output_text"
        ]
        return "\n".join(parts)
    if provider == "claude":
        return "\n".join(
            block["text"] for block in data["content"] if block["type"] == "text"
        )
    if provider == "ollama":
        return data["message"]["content"]
    if protocol == "simple":
        return data.get("response") or data.get("answer") or data["text"]
    return data["choices"][0]["message"]["content"]


class CustomAPIProvider(AssistantProvider):
    def __init__(
        self,
        provider: Provider,
        profile: Profile,
        key: str,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.provider = provider
        self.profile = profile
        self.key = key
        self.transport = transport

    async def generate_response(self, query: str, context: dict) -> Reply:
        if self.provider == "private":
            raise ProviderError("The private runtime cannot use HTTP.")
        headers, body = request_parts(
            self.provider, self.profile, self.key, query, context
        )
        try:
            async with (
                asyncio.timeout(120),
                httpx.AsyncClient(
                    transport=self.transport,
                    trust_env=False,
                    follow_redirects=False,
                    timeout=httpx.Timeout(110, connect=10),
                ) as client,
                client.stream(
                    "POST", self.profile.endpoint, headers=headers, json=body
                ) as reply,
            ):
                if reply.status_code in (401, 403):
                    raise ProviderError(
                        "Access denied. Check the API key and model permissions."
                    )
                if reply.status_code == 429:
                    raise ProviderError(
                        "Provider rate or usage limit reached. Check the account and try later."
                    )
                if reply.status_code == 404:
                    raise ProviderError(
                        "Endpoint or model unavailable. Check the URL and model name."
                    )
                if not reply.is_success:
                    raise ProviderError(
                        f"Provider returned HTTP {reply.status_code}. Check the model and endpoint."
                    )
                raw = bytearray()
                async for chunk in reply.aiter_bytes():
                    if len(raw) + len(chunk) > 2_000_000:
                        raise ProviderError("Provider response exceeded 2 MB.")
                    raw.extend(chunk)
            text = extract_text(self.provider, self.profile.protocol, json.loads(raw))
            if not isinstance(text, str) or not text.strip():
                raise ProviderError(
                    "No text returned. Check the model, token budget and response format."
                )
            if self.key:
                text = text.replace(self.key, "[redacted]")
            text = text.strip()
            if len(text) > 32000:
                text = text[:31960] + "\n[Response truncated]"
        except (TimeoutError, httpx.TimeoutException) as exc:
            raise ProviderError(
                "Provider timed out. Check the model and try again."
            ) from exc
        except (httpx.HTTPError, httpx.InvalidURL) as exc:
            raise ProviderError(
                "Could not reach the provider. Check the service, URL and TLS certificate."
            ) from exc
        except (
            AttributeError,
            IndexError,
            KeyError,
            TypeError,
            ValueError,
            RecursionError,
        ) as exc:
            raise ProviderError(
                "Unexpected provider response. Check the API format."
            ) from exc
        return Reply(
            response=text,
            action=None,
            match=self.profile.model,
            method=self.provider,
            score=0,
        )


async def installed_models(transport: httpx.AsyncBaseTransport | None) -> list[str]:
    try:
        async with httpx.AsyncClient(
            transport=transport, trust_env=False, timeout=5
        ) as client:
            response = await client.get("http://127.0.0.1:11434/api/tags")
            response.raise_for_status()
            return [
                item["name"]
                for item in response.json()["models"]
                if isinstance(item.get("name"), str)
            ][:500]
    except (httpx.HTTPError, ValueError, TypeError, KeyError, AttributeError) as exc:
        raise ProviderError(
            "Local Ollama unavailable. Start Ollama on port 11434 and retry."
        ) from exc
