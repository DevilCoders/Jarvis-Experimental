"""Minimal adapter for a user-owned Python runtime. Copy beside your local engine."""

import json
import sys
from collections.abc import Callable
from typing import TextIO


def serve(
    generate: Callable[..., str],
    source: TextIO = sys.stdin,
    sink: TextIO = sys.stdout,
) -> None:
    """Load your engine once before calling serve. Exit on EOF or protocol failure."""
    for line in source:
        request = json.loads(line)
        if request["version"] != 1:
            raise ValueError("Unsupported protocol version")
        answer = generate(
            model=request["model"],
            task=request["task"],
            instructions=request["instructions"],
            messages=request["messages"],
        )
        if not isinstance(answer, str) or not answer.strip() or len(answer) > 32000:
            raise ValueError("Expected 1 to 32000 characters of text")
        print(json.dumps({"response": answer}), file=sink, flush=True)
