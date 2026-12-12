"""Exercise production provider adapters without using any paid account or private model."""

import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from backend.main import create_app
from backend.providers.custom_api import ANTHROPIC, CLOUD, LOCAL, OPENAI
from examples.private_runtime import serve

ORIGIN = "http://127.0.0.1:3210"
RUNTIME = Path(__file__).with_name("runtime_fixture.py").resolve()
KEY = "synthetic-session-test-value"
QUESTION = "Describe tensor contraction"


class ProviderTests(unittest.TestCase):
    def test_reference_bridge(self):
        body = {
            "version": 1,
            "model": "demo",
            "task": "code",
            "instructions": "test",
            "messages": [{"role": "user", "content": "first\nsecond"}],
        }
        output = io.StringIO()
        serve(
            lambda **request: request["messages"][-1]["content"],
            io.StringIO(json.dumps(body) + "\n"),
            output,
        )
        self.assertEqual(len(output.getvalue().splitlines()), 1)
        self.assertEqual(json.loads(output.getvalue())["response"], "first\nsecond")

    def setUp(self):
        env = self.enterContext(patch.dict(os.environ))
        for name in list(env):
            if name.startswith("JARVIS_") or name.endswith("_API_KEY"):
                del env[name]
        self.path = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.calls = []
        self.reply = httpx.Response(
            200, json={"response": "test answer", "action": "clear"}
        )
        self.connect()

    def connect(self):
        def handler(req):
            self.calls.append(req)
            return self.reply

        self.client = self.enterContext(
            TestClient(
                create_app(self.path, ORIGIN, transport=httpx.MockTransport(handler)),
                base_url=ORIGIN,
                headers={"X-Jarvis": "1", "Origin": ORIGIN},
            )
        )
        self.initial = (
            self.client.get("/api/init").json()
            if "JARVIS_SESSION" not in os.environ
            else None
        )

    def save(
        self, name, routing="off", key=None, *, status=200, forget=False, **fields
    ):
        saved = self.initial["ai"]["profiles"][name]
        response = self.client.post(
            "/api/ai/settings",
            json={
                "provider": name,
                "profile": {**saved, **fields},
                "routing": routing,
                "key": key,
                "forget": forget,
            },
        )
        self.assertNotIn(KEY, response.text)
        self.assertEqual(response.status_code, status, response.text)
        return response.json()

    def ask(self, provider, text=QUESTION, *, status=200, **extra):
        r = self.client.post(
            "/api/ai/ask", json={"provider": provider, "text": text, **extra}
        )
        self.assertEqual(r.status_code, status, r.text)
        self.assertNotIn(KEY, r.text)
        if status == 200:
            self.assertIsNone(r.json()["action"])
            self.assertEqual(r.json()["method"], provider)
        return r.json()

    def query(self, text=QUESTION, source="typed", provider="custom"):
        r = self.client.post(
            "/api/query", json={"source": source, "text": text, "provider": provider}
        )
        self.assertEqual(r.status_code, 200)
        return r.json()

    def test_codex_and_claude_protocols(self):
        self.assertIn("API key", self.ask("codex", status=502)["detail"])
        self.assertFalse(self.calls)
        prior = [
            {"role": "user", "content": "one"},
            {"role": "assistant", "content": "two"},
        ]
        for name, url, data in [
            (
                "codex",
                OPENAI,
                {
                    "output": [
                        {"type": "reasoning"},
                        {
                            "type": "message",
                            "content": [{"type": "output_text", "text": "three"}],
                        },
                    ]
                },
            ),
            (
                "claude",
                ANTHROPIC,
                {
                    "content": [
                        {"type": "tool_use", "name": "clear"},
                        {"type": "text", "text": "three"},
                    ]
                },
            ),
        ]:
            self.save(name, key=KEY, model="example")
            self.reply = httpx.Response(200, json=data)
            self.assertEqual(
                self.ask(name, task="debug", history=prior)["response"], "three"
            )
            req = self.calls[-1]
            self.assertEqual(str(req.url), url)
            self.assertEqual(req.method, "POST")
            body = json.loads(req.content)
            self.assertEqual(body["model"], "example")
            self.assertNotIn(KEY, req.content.decode())
            if name == "codex":
                self.assertEqual(req.headers["Authorization"], "Bearer " + KEY)
                self.assertFalse(body["store"])
                self.assertEqual(body["input"][:-1], prior)
                self.assertIn("regression", body["instructions"])
            else:
                self.assertEqual(req.headers["x-api-key"], KEY)
                self.assertEqual(req.headers["anthropic-version"], "2023-06-01")
                self.assertEqual(body["messages"][:-1], prior)
                self.assertIn("regression", body["system"])

    def test_ollama_local_cloud_and_discovery(self):
        os.environ["OLLAMA_API_KEY"] = KEY
        self.save("ollama")
        self.reply = httpx.Response(200, json={"models": [{"name": "installed"}]})
        self.assertEqual(self.client.get("/api/ai/models").json(), ["installed"])
        self.assertEqual(self.calls[-1].url.path, "/api/tags")
        self.assertNotIn("Authorization", self.calls[-1].headers)
        for endpoint in [LOCAL, CLOUD]:
            self.save("ollama", endpoint=endpoint)
            self.reply = httpx.Response(200, json={"message": {"content": "result"}})
            self.ask("ollama")
            req = self.calls[-1]
            self.assertEqual(str(req.url), endpoint)
            self.assertEqual(
                req.headers.get("Authorization"),
                "Bearer " + KEY if endpoint == CLOUD else None,
            )
            self.assertFalse(json.loads(req.content)["stream"])

    def test_custom_key_bound_to_url_only(self):
        a, b = "https://example.test/a", "http://127.0.0.1:8081/ask"
        os.environ.update(JARVIS_CUSTOM_URL=a, JARVIS_CUSTOM_API_KEY=KEY)
        self.save("custom", endpoint=a)
        self.reply = httpx.Response(
            200, json={"choices": [{"message": {"content": "answer"}}]}
        )
        self.ask("custom")
        self.assertEqual(self.calls[-1].headers["Authorization"], "Bearer " + KEY)
        self.assertEqual(
            json.loads(self.calls[-1].content)["messages"][0]["role"], "system"
        )
        self.save("custom", endpoint=a, key="replacement")
        self.save("custom", endpoint=b, protocol="simple")
        self.reply = httpx.Response(200, json={"answer": "ok", "action": "clear"})
        self.ask("custom")
        self.assertNotIn("Authorization", self.calls[-1].headers)
        self.assertEqual(json.loads(self.calls[-1].content)["query"], QUESTION)

    def test_session_key_and_profiles_separate_from_queries(self):
        original = self.initial["config"]
        saved = self.save("claude", "typed", key=KEY, model="updated")
        self.assertEqual(saved["credentials"]["claude"], "session")
        self.assertEqual(
            self.save("claude", forget=True)["credentials"]["claude"], "none"
        )
        self.save("claude", "typed", key=KEY, model="updated")
        self.assertNotIn(KEY, self.client.get("/api/init").text)
        self.assertNotIn(KEY.encode(), (self.path / "jarvis.db").read_bytes())
        self.connect()
        self.assertEqual(self.initial["config"], original)
        ai = self.initial["ai"]
        self.assertEqual(
            (ai["active"], ai["routing"], ai["profiles"]["claude"]["model"]),
            ("claude", "typed", "updated"),
        )
        self.assertEqual(ai["credentials"]["claude"], "none")

    def test_unsafe_inputs_and_session_guard(self):
        for endpoint in [
            "https://a@b",
            "http://remote.test",
            "file:///tmp/x",
            "https://a/?key=" + KEY,
            "http://localhost:999999/x",
        ]:
            self.save("custom", endpoint=endpoint, key=KEY, status=422)
        self.save("private", key=KEY, status=422)
        self.save("codex", endpoint="https://other.test", key=KEY, status=422)
        self.save("ollama", key=KEY, status=422)
        self.save("claude", key=KEY + " invalid", status=422)
        self.ask("claude", history=[{"role": "system", "content": KEY}], status=422)
        os.environ["JARVIS_SESSION"] = KEY
        self.connect()
        self.assertEqual(self.client.get("/api/init").status_code, 403)
        self.assertEqual(
            self.client.get("/api/init", headers={"X-Jarvis-Session": KEY}).status_code,
            200,
        )
        self.assertFalse(self.calls)

    def test_queries_workflows_and_consent(self):
        config = self.initial["config"]
        config["workflows"] = [{"id": "a", "name": "Brief", "steps": ["time", "date"]}]
        config["rules"].append(
            {"id": "own", "patterns": ["my local phrase"], "responses": ["kept"]}
        )
        self.assertEqual(self.client.put("/api/config", json=config).status_code, 200)
        self.save("custom", protocol="simple")
        self.assertEqual(self.query()["method"], "fallback")
        self.save("custom", "typed", protocol="simple")
        self.assertEqual(self.query("Jarvis run brief")["method"], "workflow")
        self.assertEqual(self.query("my local phrase")["response"], "kept")
        self.assertEqual(self.query("open calculator")["action"], "calculator")
        for source in ("local", "voice"):
            self.assertEqual(self.query(source=source)["method"], "fallback")
        self.assertEqual(self.query(provider="codex")["method"], "fallback")
        self.assertFalse(self.calls)
        self.assertEqual(self.query()["method"], "custom")
        self.save("custom", "voice", protocol="simple")
        self.assertEqual(self.query(source="voice")["method"], "custom")
        self.assertEqual(len(self.calls), 2)
        for req in self.calls:
            self.assertEqual(json.loads(req.content)["history"], [])
            self.assertNotIn(b"my local phrase", req.content)

    def test_errors_do_not_echo_keys_or_redirect(self):
        self.save("custom", "typed", key=KEY, protocol="simple")
        for code in (302, 401, 404, 429, 500, 200):
            self.reply = httpx.Response(
                code, content=KEY, headers={"Location": "https://other.test/"}
            )
            answer = self.query()
            self.assertEqual(answer["method"], "fallback")
            self.assertIn("notice", answer)
            self.assertNotIn(KEY, str(answer))
        self.assertEqual(len(self.calls), 6)
        self.reply = httpx.Response(200, json={"text": "echo " + KEY})
        self.assertEqual(self.ask("custom")["response"], "echo [redacted]")

    def test_runtime_supersedes_saved_provider_even_if_missing(self):
        self.save("ollama", "voice")
        os.environ.update(JARVIS_PRIVATE_RUNTIME="absent", OLLAMA_API_KEY=KEY)
        self.connect()
        ai = self.initial["ai"]
        self.assertTrue(ai["runtime_only"])
        self.assertFalse(ai["runtime_configured"])
        self.assertEqual(ai["active"], "private")
        self.assertEqual(ai["credentials"], {"private": "none"})
        self.ask("private", status=502)
        self.ask("ollama", status=502)
        self.save("ollama", status=502)
        self.assertEqual(self.client.get("/api/ai/models").status_code, 502)
        self.assertFalse(self.calls)

    def test_private_runtime_isolation_reuse_and_failure(self):
        self.save("codex", "voice", key=KEY)
        os.environ.update(
            JARVIS_PRIVATE_ONLY="1",
            OPENAI_API_KEY=KEY,
            JARVIS_PRIVATE_WEIGHTS="unused-local-path",
        )
        self.connect()
        self.assertEqual(self.initial["ai"]["active"], "private")
        self.assertFalse(self.initial["ai"]["runtime_configured"])
        self.assertNotIn("unused-local-path", str(self.initial))
        self.ask("private", status=502)
        self.ask("codex", status=502)
        self.save("custom", status=502)
        self.assertEqual(self.client.get("/api/ai/models").status_code, 502)
        os.environ.update(
            JARVIS_PRIVATE_RUNTIME=sys.executable,
            JARVIS_PRIVATE_ARGS=json.dumps(["-u", str(RUNTIME)]),
        )
        self.save("private", "typed")
        one = self.ask(
            "private",
            "local\nλ",
            task="code",
            history=[{"role": "user", "content": "hello"}],
        )
        self.assertEqual(one["response"], "fixture 1 code 2 local\nλ")
        self.assertIn("fixture 2", self.query(provider="private")["response"])
        broken = self.query("break protocol", provider="private")
        self.assertEqual(broken["method"], "fallback")
        self.assertIn("Private runtime failed", broken["notice"])
        self.assertIn("fixture 1", self.ask("private")["response"])
        self.assertFalse(self.calls)
