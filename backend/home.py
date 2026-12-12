"""Optional, allowlisted Home Assistant lights. No entity discovery or arbitrary services."""

import asyncio
import os
import re
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict

from .providers.custom_api import Profile


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid")
    entity: str
    action: Literal["turn_on", "turn_off"]


def routes(private_only: bool, transport=None):
    router = APIRouter(prefix="/api/home")

    def settings():
        if private_only:
            raise HTTPException(403, "External services disabled in private-only mode.")
        token = os.getenv("JARVIS_HA_TOKEN", "")
        base = os.getenv("JARVIS_HA_URL", "").rstrip("/")
        lights = list(
            dict.fromkeys(
                s.strip()
                for s in os.getenv("JARVIS_HA_LIGHTS", "").split(",")
                if s.strip()
            )
        )
        try:
            if (
                not token
                or not token.isascii()
                or not token.isprintable()
                or not base
                or not 1 <= len(lights) <= 16
                or not all(re.fullmatch(r"light\.[a-z0-9_]{1,80}", x) for x in lights)
            ):
                raise ValueError()
            Profile(model="lights", endpoint=base)
        except ValueError:
            raise HTTPException(
                422,
                "Set JARVIS_HA_URL, JARVIS_HA_TOKEN and JARVIS_HA_LIGHTS before startup.",
            )
        return lights, httpx.AsyncClient(
            base_url=base + "/api/",
            headers={"Authorization": "Bearer " + token},
            timeout=6,
            transport=transport,
            trust_env=False,
            follow_redirects=False,
        )

    @router.post("/status")
    async def status():
        lights, client = settings()

        async def sample(entity):
            try:
                response = await client.get("states/" + entity)
                response.raise_for_status()
                value = response.json()["state"]
                if value in ("on", "off"):
                    return value
            except (httpx.HTTPError, ValueError, TypeError, KeyError):
                pass
            return "unavailable"

        async with client:
            return dict(
                zip(
                    lights,
                    await asyncio.gather(*(sample(x) for x in lights)),
                    strict=True,
                )
            )

    @router.post("/light")
    async def change(message: Action):
        lights, client = settings()
        async with client:
            if message.entity not in lights:
                raise HTTPException(403, "Light not enabled.")
            try:
                response = await client.post(
                    "services/light/" + message.action,
                    json={"entity_id": message.entity},
                )
                response.raise_for_status()
            except httpx.HTTPError:
                raise HTTPException(
                    502,
                    "Check the light state. The service did not confirm the command.",
                )
            return {"accepted": True}

    return router
