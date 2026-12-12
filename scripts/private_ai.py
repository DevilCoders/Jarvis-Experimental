"""Opt-in local launcher. This script never imports the user's engine or reads weights."""

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = {"entry": "", "args": [], "weights": "weights"}


def local_path(root: Path, name: str) -> Path:
    # Validate before resolving so absolute paths, parent traversal and network
    # paths cannot cause an access outside the private workspace.
    relative = Path(name)
    if (
        not relative.parts
        or relative.anchor
        or ".." in relative.parts
        or "\\" in name
        or ":" in name
        or "\0" in name
    ):
        raise ValueError("Use simple project-relative paths with forward slashes.")
    path = root
    for part in relative.parts:
        path = path / part
        if path.is_symlink() or getattr(path, "is_junction", lambda: False)():
            raise ValueError("Private AI paths must not use links or junctions.")
    return path


def initialize(project: Path) -> None:
    root = local_path(project, "private-ai")
    root.mkdir(mode=0o700, exist_ok=True)
    for folder in ("runtime", "weights"):
        local_path(root, folder).mkdir(mode=0o700, exist_ok=True)
    # Exclusive creation preserves the user's edits on reruns and upgrades.
    templates = {
        "runtime.json": json.dumps(DEFAULT, indent=2) + "\n",
        "runtime/bridge.py": (ROOT / "examples/private_bridge.py").read_text("utf8"),
        "runtime/private_runtime.py": (ROOT / "examples/private_runtime.py").read_text(
            "utf8"
        ),
    }
    for name, body in templates.items():
        try:
            with local_path(root, name).open("x", encoding="utf8") as file:
                file.write(body)
        except FileExistsError:
            pass


def private_environment(project: Path) -> dict[str, str]:
    env = {
        key: value
        for key, value in os.environ.items()
        if not key.upper().startswith("JARVIS_PRIVATE_")
    }
    env["JARVIS_PRIVATE_ONLY"] = "1"
    root = local_path(project, "private-ai")
    config = local_path(root, "runtime.json")
    if not config.exists():
        return env
    if not config.is_file() or config.stat().st_size > 16384:
        raise ValueError("Expected a small runtime.json file.")
    settings = json.loads(config.read_text(encoding="utf-8-sig"))
    if not isinstance(settings, dict) or set(settings) != set(DEFAULT):
        raise ValueError("runtime.json requires entry, args and weights.")
    entry, args, weights = (settings[k] for k in ("entry", "args", "weights"))
    if not (
        isinstance(entry, str)
        and isinstance(weights, str)
        and isinstance(args, list)
        and all(isinstance(a, str) and "\0" not in a for a in args)
    ):
        raise ValueError("Use text paths and a JSON array of string arguments.")
    if not entry:
        return env  # No implicit discovery or execution of a dropped file.
    executable = local_path(root, entry)
    data = local_path(root, weights)
    if not entry.startswith("runtime/") or not executable.is_file():
        raise ValueError("Choose an existing entry under private-ai/runtime/.")
    if not (weights == "weights" or weights.startswith("weights/")) or not (
        data.is_file() or data.is_dir()
    ):
        raise ValueError(
            "Choose an existing file or directory under private-ai/weights/."
        )
    if executable.suffix.lower() == ".py":
        args = ["-u", str(executable), *args]
        executable = Path(sys.executable)
    elif (
        (os.name == "nt" and executable.suffix.lower() != ".exe")
        or executable.suffix.lower() in {".cmd", ".bat"}
        or not os.access(executable, os.X_OK)
    ):
        raise ValueError("Choose an executable for this OS or a Python script.")
    env.update(
        JARVIS_PRIVATE_RUNTIME=str(executable),
        JARVIS_PRIVATE_ARGS=json.dumps(args),
        JARVIS_PRIVATE_WEIGHTS=str(data),
    )
    return env


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("init", "start"))
    parser.add_argument(
        "--desktop", type=Path, help="Installed or extracted Jarvis executable"
    )
    options = parser.parse_args()
    try:
        if options.action == "init":
            initialize(ROOT)
            print(
                "Local private-ai/ is ready. Existing files were kept. See docs/PRIVATE_RUNTIME.md."
            )
            return 0
        env = private_environment(ROOT)
        if options.desktop:
            command = [str(options.desktop.resolve(strict=True))]
        else:
            electron = "electron.exe" if os.name == "nt" else "electron"
            command = [str(ROOT / "node_modules/electron/dist" / electron), "."]
        return subprocess.call(command, cwd=ROOT, env=env)
    except (OSError, ValueError) as exc:
        # Keep user paths, argument values and raw configuration out of diagnostics.
        parser.error(
            str(exc)
            if type(exc) is ValueError
            else "Check your local files, JSON and desktop installation."
        )


if __name__ == "__main__":
    sys.exit(main())
