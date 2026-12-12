"""Host telemetry and optional explicit service checks. Never enumerate remote targets."""

import asyncio
import json
import math
import os
import shutil
import time
from pathlib import Path

import httpx
import psutil
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .providers.custom_api import Profile


class Service(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    endpoint: str = Field(min_length=1, max_length=1024)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


def routes(folder: Path, private_only: bool, transport=None):
    router = APIRouter(prefix="/api/fleet")

    @router.get("")
    def snapshot():
        network = psutil.net_io_counters()
        drive = psutil.disk_usage(str(folder))
        try:
            battery = (
                psutil.sensors_battery() if hasattr(psutil, "sensors_battery") else None
            )
        except (psutil.Error, OSError):
            battery = None
        processes = []
        for item in psutil.process_iter(["name", "pid", "memory_info"]):
            try:
                mem = item.info["memory_info"]
                if mem:
                    processes.append(
                        {
                            "pid": item.pid,
                            "name": item.info["name"] or "Unknown",
                            "mb": round(mem.rss / 2**20, 1),
                        }
                    )
            except (psutil.Error, OSError):
                pass
        return {
            "timestamp": time.time(),
            "up": int(time.time() - psutil.boot_time()),
            "disk": drive.percent,
            "free": round(drive.free / 2**30, 1),
            "sent": network.bytes_sent if network else 0,
            "received": network.bytes_recv if network else 0,
            "battery": round(battery.percent)
            if battery and math.isfinite(battery.percent)
            else None,
            "processes": sorted(processes, key=lambda p: -p["mb"])[:35],
            "tools": {
                tool: bool(shutil.which(tool))
                for tool in (
                    "git",
                    "docker",
                    "podman",
                    "kubectl",
                    "virsh",
                    "ssh",
                    "node",
                )
            },
            "monitors": bool(os.getenv("JARVIS_MONITORS")) and not private_only,
        }

    @router.post("/check")
    async def check():
        if private_only:
            raise HTTPException(403, "External checks disabled.")
        try:
            raw = json.loads(os.getenv("JARVIS_MONITORS", "[]"))
            if not isinstance(raw, list) or len(raw) > 12:
                raise ValueError()
            entries = [Service.model_validate(s) for s in raw]
            for s in entries:
                Profile(model="service", endpoint=s.endpoint)
        except (ValueError, TypeError):
            raise HTTPException(
                422,
                "Check JARVIS_MONITORS. Use up to twelve named HTTPS or loopback HTTP services with coordinates.",
            )

        async def sample(item):
            start = time.monotonic()
            try:
                async with httpx.AsyncClient(
                    transport=transport,
                    trust_env=False,
                    follow_redirects=False,
                    timeout=4,
                ) as client:
                    result = await client.head(item.endpoint)
                    code = result.status_code
            except (httpx.HTTPError, httpx.InvalidURL):
                code = 0
            return {
                **item.model_dump(exclude={"endpoint"}),
                "status": code,
                "ms": round(1000 * (time.monotonic() - start)),
            }

        return await asyncio.gather(*(sample(item) for item in entries))

    return router
