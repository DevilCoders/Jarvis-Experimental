"""Test process for the JARVIS JSON lines protocol. No models or networking."""

import json
import os
import sys
import time

for count, line in enumerate(sys.stdin, 1):
    request = json.loads(line)
    assert request["version"] == 1
    assert request["instructions"]
    assert request["messages"][-1]["role"] == "user"
    assert not any(name.endswith("_API_KEY") for name in os.environ)
    assert "JARVIS_SESSION" not in os.environ
    assert os.getenv("HF_HUB_OFFLINE") == "1"
    assert "JARVIS_PRIVATE_RUNTIME" not in os.environ
    question = request["messages"][-1]["content"]
    if question == "break protocol":
        print("invalid", flush=True)
        continue
    if question == "stall":
        time.sleep(20)
    text = f"fixture {count} {request['task']} {len(request['messages'])} {question}"
    print(
        json.dumps(
            {
                "response": text,
                "action": "browser",
                "output_tokens": 5,
                "options_applied": bool(request.get("options")),
            }
        ),
        flush=True,
    )
