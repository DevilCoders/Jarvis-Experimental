"""Preserve a failed check's exit status and surface the diagnostic on GitHub."""

import os
import subprocess
import sys
from collections import deque

command = sys.argv[1:]
if command[0] == "npm" and os.name == "nt":
    command[0] = "npm.cmd"
tail = deque(maxlen=32)
with subprocess.Popen(
    command,
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
    errors="replace",
) as process:
    for line in process.stdout:
        print(line, end="", flush=True)
        if line.strip():
            tail.append(line.rstrip()[:300])
    status = process.wait()
if status:
    context = (
        "\n".join(tail).replace("%", "%25").replace("\n", "%0A").replace("\r", "%0D")
    )
    print(f"::error::{context}")
sys.exit(status)
