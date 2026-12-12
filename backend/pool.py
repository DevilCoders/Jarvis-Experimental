"""Fixed worker endpoints only. No shell inputs, model context or implicit file transfers."""

import asyncio
import json
import os
import re
from typing import Annotated
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException
from pydantic import Field

from .extensions import Invocation
from .providers.custom_api import Profile
from .worker import Digest, Strict, Target


class Selection(Strict):
    workers: list[str] = Field(min_length=1, max_length=8)


class Batch(Selection):
    plugin: str
    digest: Digest
    lines: list[Annotated[str, Field(min_length=1, max_length=2048)]] = Field(
        min_length=1, max_length=40
    )


class State(Strict):
    version: int
    active: Digest | None
    previous: Digest | None
    publishers: list[Digest]


class Node:
    def __init__(self, name, url, token, transport):
        self.name = name
        self.url = url
        self.token = token
        self.transport = transport

    async def request(self, route, body=None):
        try:
            async with (
                asyncio.timeout(12),
                httpx.AsyncClient(
                    transport=self.transport,
                    trust_env=False,
                    follow_redirects=False,
                    timeout=10,
                ) as client,
            ):
                headers = (
                    {"Authorization": "Bearer " + self.token}
                    if body is not None
                    else {}
                )
                async with client.stream(
                    "POST" if body is not None else "GET",
                    self.url + route,
                    json=body,
                    headers=headers,
                ) as res:
                    res.raise_for_status()
                    payload = bytearray()
                    async for chunk in res.aiter_bytes():
                        payload.extend(chunk)
                        if len(payload) > 400000:
                            raise ValueError()
                    if body is None:
                        return res.headers.get("x-jarvis-revision"), bytes(payload)
                    data = json.loads(payload)
                    if not isinstance(data, dict):
                        raise TypeError()
                    return data
        except (
            ValueError,
            OSError,
            TypeError,
            httpx.HTTPError,
            httpx.InvalidURL,
            TimeoutError,
            RecursionError,
        ) as exc:
            code = (
                f"HTTP {exc.response.status_code}"
                if isinstance(exc, httpx.HTTPStatusError)
                else "connection or protocol error"
            )
            raise HTTPException(502, f"{self.name} · {code}") from exc

    async def status(self, site):
        try:
            result = State.model_validate(
                await self.request("/v1/status", {"site": site})
            )
            if result.version != 1:
                raise ValueError()
            return result
        except ValueError:
            raise HTTPException(502, f"{self.name} · incompatible worker")


class Pool:
    def __init__(self, private_only, registry, transport=None):
        self.registry = registry
        self.nodes = {}
        self.issue = ""
        self.slots = asyncio.Semaphore(8)
        try:
            config = json.loads(os.getenv("JARVIS_WORKERS", "{}"))
            if not isinstance(config, dict) or len(config) > 8:
                raise ValueError()
            for name, address in config.items():
                if not re.fullmatch(r"[A-Z][A-Z0-9_]{0,23}", name) or not isinstance(
                    address, str
                ):
                    raise ValueError()
                url = Profile(model="worker", endpoint=address.rstrip("/")).endpoint
                parts = urlsplit(url)
                if (
                    not parts.hostname
                    or parts.path
                    or url in [n.url for n in self.nodes.values()]
                ):
                    raise ValueError()
                if private_only and parts.hostname not in ("127.0.0.1", "::1"):
                    self.issue = "Remote workers are disabled in private-only mode."
                    continue
                token = os.getenv("JARVIS_WORKER_" + name + "_TOKEN", "")
                if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token):
                    raise ValueError()
                self.nodes[name] = Node(name, url, token, transport)
        except (ValueError, TypeError):
            self.issue = (
                "Invalid JARVIS_WORKERS or worker token. Check the setup guide."
            )
            self.nodes.clear()

    def select(self, data):
        if len(set(data.workers)) != len(data.workers) or any(
            w not in self.nodes for w in data.workers
        ):
            raise HTTPException(422, "Choose distinct configured workers.")
        return [self.nodes[name] for name in data.workers]

    async def check(self, target: Target):
        async def sample(node):
            try:
                status = await node.status(target.site)
                return {"name": node.name, **status.model_dump()}
            except HTTPException as e:
                return {"name": node.name, "error": e.detail}

        return await asyncio.gather(*(sample(n) for n in self.nodes.values()))

    async def batch(self, data: Batch):
        nodes = self.select(data)
        task = Invocation(id=data.plugin, digest=data.digest, text="")
        pack = self.registry.executable(task)
        key = pack.verify()["fingerprint"]
        if len(nodes) > len(data.lines):
            raise HTTPException(422, "Supply at least one line per selected worker.")
        states = await asyncio.gather(*(node.status("Batch") for node in nodes))
        if any(key not in state.publishers for state in states):
            raise HTTPException(
                403, "This publisher must be trusted by every selected worker."
            )
        results = [None] * len(data.lines)

        async def lane(offset, node):
            for i in range(offset, len(data.lines), len(nodes)):
                self.registry.executable(task)
                try:
                    async with self.slots:
                        result = await node.request(
                            "/v1/transform",
                            {"pack": pack.model_dump(), "text": data.lines[i]},
                        )
                    text = result.get("text")
                    if not isinstance(text, str) or len(text) > 8192:
                        raise HTTPException(502, "Invalid result")
                    results[i] = {"worker": node.name, "text": text}
                except HTTPException as e:
                    results[i] = {"worker": node.name, "error": e.detail}

        await asyncio.gather(*(lane(i, node) for i, node in enumerate(nodes)))
        return results
