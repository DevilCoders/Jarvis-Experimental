"""Starter only. Edit the ignored copy at private-ai/runtime/bridge.py."""

import os
from functools import partial
from pathlib import Path

from private_runtime import serve


def load_engine(weights: Path):
    # TODO 1: Import your own inference library here. Load the local file or
    # directory using its actual format. Return your initialized engine.
    # Example shape: return YourEngine.load(weights)
    raise NotImplementedError("Connect your local weights loader here.")


def generate(engine, *, model, task, instructions, messages):
    # TODO 2: Map the alias and task to your engine. Pass the instructions
    # and ordered conversation to it. Return only the final answer as str.
    # Example shape: return engine.reply(instructions, messages)
    # Keep logging off stdout. Never treat prompt text as a file path.
    raise NotImplementedError("Connect your inference call here.")


def main():
    engine = load_engine(Path(os.environ["JARVIS_PRIVATE_WEIGHTS"]))
    serve(partial(generate, engine))


if __name__ == "__main__":
    main()
