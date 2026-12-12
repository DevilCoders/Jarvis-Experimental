import io
import tempfile
import unittest
import wave
from array import array
from pathlib import Path

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.main import create_app
from backend.providers.rule_based import Rule, RuleBasedProvider
from backend.store import Store

ORIGIN = "http://127.0.0.1:3210"


class MatchTests(unittest.IsolatedAsyncioTestCase):
    async def match(self, text, *rules):
        return await RuleBasedProvider().generate_response(
            text, {"rules": rules, "variables": {"ram": "40"}, "fallback": "Unknown"}
        )

    async def test_case_punctuation_alias_and_variables(self):
        rule = Rule(id="a", patterns=["ram", "memory usage"], responses=["{ram}%"])
        reply = await self.match("Jarvis, MeMory usage?", rule)
        self.assertEqual(reply["response"], "40%")

    async def test_keyword_priority_and_disable(self):
        low = Rule(id="a", patterns=["show cpu now"], responses=["A"])
        high = Rule(
            id="b", patterns=["show cpu"], mode="keyword", priority=2, responses=["B"]
        )
        self.assertEqual((await self.match("show cpu now", low, high))["match"], "b")
        high.enabled = False
        self.assertEqual((await self.match("show cpu now", low, high))["match"], "a")
        high.enabled = True
        self.assertIsNone((await self.match("show cpus", high))["match"])

    async def test_fuzzy_opt_in(self):
        rule = Rule(id="a", patterns=["temperature"], responses=["A", "B"])
        self.assertEqual((await self.match("temperatur", rule))["response"], "Unknown")
        rule.mode = "fuzzy"
        reply = await self.match("temperatur", rule)
        self.assertEqual(reply["method"], "fuzzy")
        self.assertIn(reply["response"], ["A", "B"])


class ApplicationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)
        self.client = TestClient(
            create_app(self.path, ORIGIN),
            base_url=ORIGIN,
            headers={"X-Jarvis": "1", "Origin": ORIGIN},
        )
        self.enterContext(self.client)

    def query(self, text):
        response = self.client.post("/api/query", json={"text": text})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_commands(self):
        for phrase, action in [
            ("Jarvis, wake up.", "wake"),
            ("go to sleep", "sleep"),
            ("show system information", "get_system_info"),
            ("stop talking", "stop"),
            ("clear conversation", "clear"),
            ("open calculator", "calculator"),
        ]:
            self.assertEqual(self.query(phrase)["action"], action)
        self.assertIn("The time is", self.query("Jarvis, what time is it?")["response"])
        self.assertIn(
            "not currently registered", self.query("unregistered phrase")["response"]
        )

    def test_persistence_and_invalid_import_atomicity(self):
        config = self.client.get("/api/init").json()["config"]
        config["rules"] = [
            {"id": "new", "patterns": ["custom phrase"], "responses": ["ack"]}
        ]
        config["settings"]["fallback"] = "No rule"
        self.assertEqual(self.client.put("/api/config", json=config).status_code, 200)
        self.assertEqual(self.query("custom phrase")["response"], "ack")
        self.assertEqual(self.query("strange")["response"], "No rule")
        config["rules"][0]["action"] = "arbitrary"
        self.assertEqual(self.client.put("/api/config", json=config).status_code, 422)
        self.assertIsNone(Store(self.path / "jarvis.db").load().rules[0].action)
        del config["rules"][0]["action"]
        config["rules"] *= 2
        self.assertEqual(self.client.put("/api/config", json=config).status_code, 422)

    def test_same_origin_and_telemetry(self):
        self.assertEqual(
            self.client.get("/api/init", headers={"Origin": "http://bad"}).status_code,
            403,
        )
        self.assertEqual(
            self.client.get("/api/init", headers={"host": "bad"}).status_code, 403
        )
        self.assertEqual(
            self.client.get("/api/init", headers={"X-Jarvis": ""}).status_code, 403
        )
        with (
            self.assertRaises(WebSocketDisconnect),
            self.client.websocket_connect(
                "ws://127.0.0.1:3210/api/live", headers={"Origin": "http://bad"}
            ),
        ):
            pass
        with self.client.websocket_connect("ws://127.0.0.1:3210/api/live") as ws:
            ws.send_text("metrics")
            sample = ws.receive_json()
            for field in ("cpu", "ram"):
                self.assertTrue(0 <= sample[field] <= 100)
            self.assertGreaterEqual(sample["available"], 0)

    def test_offline_voice_round_trip(self):
        # Exercise the actual installed eSpeak NG library and Vosk acoustic graph.
        config = self.client.get("/api/init").json()["config"]
        for text, expected in (
            ("what time is it", "what time is it"),
            ("show system information", "show system information"),
            ("jarvis run shift two", "jarvis run shift 2"),
        ):
            if "shift" in text:
                # The recognizer must pick up a new command without a restart.
                config["workflows"] = [
                    {"id": "shift", "name": "Shift 2", "steps": ["date", "time"]}
                ]
                self.assertEqual(
                    self.client.put("/api/config", json=config).status_code, 200
                )
            data = self.client.post("/api/speech", json={"text": text})
            self.assertEqual(data.status_code, 200)
            with wave.open(io.BytesIO(data.content)) as audio:
                rate = audio.getframerate()
                pcm = array("h", audio.readframes(audio.getnframes()))
            self.assertGreater(max(pcm), 100)
            raw = array(
                "h",
                (pcm[int(i * rate / 16000)] for i in range(len(pcm) * 16000 // rate)),
            )
            reply = self.client.post(
                "/api/recognize", content=raw.tobytes() + bytes(16000)
            )
            self.assertEqual(reply.json()["text"], expected)
        self.assertEqual(self.query(expected)["method"], "workflow")
        self.assertEqual(
            self.client.post("/api/recognize", content=b"x").status_code, 422
        )
