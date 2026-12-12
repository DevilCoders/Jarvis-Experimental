import shutil
import subprocess
from datetime import datetime

import psutil

# UI actions are dispatched by name, never by interpolating model output.
ACTIONS = (
    "get_system_info",
    "calculator",
    "browser",
    "queries",
    "clear",
    "sleep",
    "wake",
    "stop",
    "settings",
    "history",
)
GPU_TOOL = shutil.which("nvidia-smi")


def metrics() -> dict:
    ram = psutil.virtual_memory()
    data = {
        "cpu": psutil.cpu_percent(interval=0.08),
        "ram": ram.percent,
        "available": round(ram.available / 2**30, 1),
        "gpu": None,
        "vram": None,
        "temp": None,
    }
    if hasattr(psutil, "sensors_temperatures"):
        try:
            sensors = psutil.sensors_temperatures()
            for group in ("coretemp", "k10temp", "cpu_thermal", "zenpower"):
                if sensors.get(group):
                    data["temp"] = round(sensors[group][0].current)
                    break
        except (OSError, ValueError):
            pass
    if GPU_TOOL:
        try:
            result = subprocess.check_output(
                [
                    GPU_TOOL,
                    "--query-gpu=utilization.gpu,memory.used,memory.total",
                    "--format=csv,noheader,nounits",
                    "-i",
                    "0",
                ],
                text=True,
                timeout=1,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            usage, used, total = map(float, result.split(","))
            data.update(gpu=usage, vram=round(100 * used / total, 1))
        except (OSError, ValueError, ZeroDivisionError, subprocess.SubprocessError):
            pass
    return data


def variables(data: dict) -> dict:
    now = datetime.now().astimezone()
    return dict(
        time=now.strftime("%I:%M %p").lstrip("0"),
        date=now.strftime("%A, %B %d, %Y"),
        **{
            key: "unavailable" if value is None else str(value)
            for key, value in data.items()
        },
    )
