import base64
import io
import json
import os
import tempfile
import unittest
import wave
import zipfile
from pathlib import Path
from unittest.mock import patch

import httpx
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi.testclient import TestClient

from backend.main import create_app
from backend.speech import engines


class Workbench(unittest.TestCase):
    def test_monitoring(self):
        with patch("psutil.sensors_battery", side_effect=OSError(), create=True):
            info = self.client.get("/api/fleet").json()
            self.assertIsNone(info["battery"])
            self.assertGreaterEqual(info["free"], 0)
        with patch.dict(
            os.environ,
            JARVIS_MONITORS='[{"name":"bad","endpoint":"file:///tmp","lat":11,"lon":44}]',
        ):
            self.assertEqual(self.client.post("/api/fleet/check").status_code, 422)

    def test_lab_no_network(self):
        for provider, alias in [("codex", "ok"), ("private", "../model")]:
            result = self.client.post(
                "/api/ai/ask",
                json={
                    "provider": provider,
                    "text": "sample",
                    "experiment": {"alias": alias},
                },
            )
            self.assertEqual(result.status_code, 422)

    def test_plugins(self):
        def sign():
            key = Ed25519PrivateKey.generate()
            manifest = json.loads(Path("examples/checklists.json").read_text())
            manifest["commands"].append({"phrase": "hello", "reply": "Override"})
            data = json.dumps(manifest).encode()
            encode = lambda b: base64.b64encode(b).decode()
            return {
                "public_key": encode(key.public_key().public_bytes_raw()),
                "payload": encode(data),
                "signature": encode(key.sign(data)),
            }

        pack = sign()

        def install(item):
            fp = self.client.post("/api/plugins/inspect", json=item).json()[
                "fingerprint"
            ]
            return self.client.post("/api/plugins/install?fingerprint=" + fp, json=item)

        self.assertEqual(
            self.client.post(
                "/api/plugins/inspect", json=pack | {"payload": "AAAA"}
            ).status_code,
            422,
        )
        self.assertEqual(install(pack).status_code, 200)
        self.assertEqual(install(sign()).status_code, 409)
        query = lambda phrase: self.client.post(
            "/api/query", json={"text": phrase}
        ).json()
        self.assertNotEqual(query("hello")["response"], "Override")
        self.assertEqual(query("recite release checklist")["method"], "plugin")
        for action in ["disable", "uninstall"]:
            self.client.post(
                "/api/plugins/manage", json={"id": "local.checklists", "action": action}
            )
            self.assertEqual(query("recite release checklist")["method"], "fallback")
        self.assertEqual(self.client.get("/api/plugins").json(), [])

    def test_research(self):
        for value in (
            b"not a PNG",
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" + b"\xff" * 40,
        ):
            self.assertEqual(
                self.client.post(
                    "/api/research/ocr",
                    content=value,
                    headers={"Content-Type": "application/octet-stream"},
                ).status_code,
                422,
            )

    def test_configured_services(self):
        calls = []

        def handle(r):
            calls.append(r)
            return httpx.Response(200, json={"state": "on"})

        url = "http://127.0.0.1:3210"
        for locked in ["1", "0"]:
            with (
                patch.dict(
                    os.environ,
                    JARVIS_HA_URL="https://home.example",
                    JARVIS_HA_TOKEN="test-only",
                    JARVIS_HA_LIGHTS="light.desk",
                    JARVIS_MONITORS='[{"name":"lab","lat":11,"lon":43,"endpoint":"https://lab.example/health"}]',
                    JARVIS_PRIVATE_ONLY=locked,
                ),
                TestClient(
                    create_app(self.home, url, transport=httpx.MockTransport(handle)),
                    base_url=url,
                    headers={"X-Jarvis": "1", "Origin": url},
                ) as c,
            ):
                states = c.post("/api/home/status")
                status = c.post("/api/fleet/check")
                self.assertEqual(
                    c.post(
                        "/api/home/light",
                        json={"entity": "light.other", "action": "turn_on"},
                    ).status_code,
                    403,
                )
                if locked == "1":
                    self.assertEqual(states.status_code, 403)
                    self.assertEqual(status.status_code, 403)
                    self.assertFalse(calls)
                    continue
                self.assertEqual(states.json(), {"light.desk": "on"})
                self.assertEqual(status.json()[0]["status"], 200)
                self.assertNotIn("endpoint", status.json()[0])
                self.assertNotIn("Authorization", calls[-1].headers)
                self.assertEqual(
                    c.post(
                        "/api/home/light",
                        json={"entity": "light.desk", "action": "turn_off"},
                    ).status_code,
                    200,
                )
                self.assertEqual(
                    str(calls[-1].url),
                    "https://home.example/api/services/light/turn_off",
                )
                self.assertEqual(calls[-1].headers["Authorization"], "Bearer test-only")

    def test_redacted_activity(self):
        self.client.post("/api/query", json={"text": "secret sample text"})
        self.client.post(
            "/api/ai/ask", json={"provider": "invalid", "text": "secret sample text"}
        )
        result = self.client.get("/api/audit")
        self.assertNotIn("secret", result.text)
        self.assertEqual([x["status"] for x in result.json()], [422, 200])
        self.client.post("/api/audit/clear")
        self.assertFalse(self.client.get("/api/audit").json())

    def test_isolated_sql(self):
        run = lambda sql: self.client.post("/api/scratch", json={"sql": sql})
        self.assertEqual(
            run("create table a(b);insert into a values(42); select b from a").json()[
                "rows"
            ],
            [["42"]],
        )
        self.assertEqual(run("select * from a").status_code, 422)
        self.assertEqual(run("attach database 'other.db' as other").status_code, 422)

    def test_speech_bridges(self):
        self.assertEqual(
            engines.pronounce("CPU usage", {"cpu": "see pee you"}), "see pee you usage"
        )
        with patch.object(engines, "execute", return_value=b"hello world\n") as run:
            self.assertEqual(engines.transcribe(bytes(1000)), "hello world")
            with wave.open(io.BytesIO(run.call_args.args[1])) as stream:
                self.assertEqual(stream.getframerate(), 16000)
        path = self.home / "fixture.onnx"
        Path(str(path) + ".json").write_text('{"audio":{"sample_rate":22050}}')
        with (
            patch.object(engines, "configured", return_value=("piper", str(path))),
            patch.object(engines, "execute", return_value=bytes(500)),
            wave.open(io.BytesIO(engines.synthesize("test", 145))) as stream,
        ):
            self.assertEqual(stream.getframerate(), 22050)
        cfg = self.client.get("/api/init").json()["config"]
        cfg["settings"]["wake_phrase"] = "hey computer"
        self.assertEqual(self.client.put("/api/config", json=cfg).status_code, 200)
        cfg["settings"]["wake_phrase"] = ".*"
        self.assertEqual(self.client.put("/api/config", json=cfg).status_code, 422)

    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, JARVIS_SESSION=""))
        url = "http://127.0.0.1:3210"
        self.client = self.enterContext(
            TestClient(
                create_app(self.home, url),
                base_url=url,
                headers={"X-Jarvis": "1", "Origin": url},
            )
        )

    def test_vault_compare_and_swap(self):
        self.assertIsNone(self.client.get("/api/vault").json())
        data = {
            "version": 1,
            "revision": 0,
            "salt": "0" * 32,
            "nonce": "1" * 24,
            "ciphertext": "A" * 64,
        }
        self.assertEqual(self.client.post("/api/vault", json=data).json(), 1)
        self.assertEqual(self.client.post("/api/vault", json=data).status_code, 409)
        self.assertNotIn("vault", self.client.get("/api/init").json()["config"])

    def test_projects(self):
        def post(op, **extra):
            return self.client.post(
                "/api/projects/" + op, json={"name": "Test", **extra}
            )

        self.assertEqual(post("create", template="python").status_code, 200)
        self.assertEqual(post("create").status_code, 409)
        for name in [
            "../bad.py",
            "a/../../main.py",
            "weights/model.py",
            "PRIVATE-AI/runtime/bridge.py",
            "C:/cmd.txt",
            ".env",
            "model.safetensors",
            "config\\test.py",
            "/tmp/x.py",
            "NUL.txt",
        ]:
            self.assertEqual(
                post("save", path=name, base="", text="x").status_code, 422, name
            )
        if os.name != "nt":
            (self.home / "projects/Test/link").symlink_to(
                self.home, target_is_directory=True
            )
            self.assertEqual(
                post("save", path="link/other.py", base="", text="x").status_code, 403
            )
        old = post("read", path="app.py").json()
        changed = {"path": "app.py", "base": old["base"], "text": "# edited"}
        result = post("save", **changed).json()
        self.assertEqual(post("save", **changed).status_code, 409)
        self.assertEqual(
            post("history/" + str(result["versions"][0]["id"]), path="app.py").json(),
            old["text"],
        )
        local = self.home / "projects/Test/private-ai"
        local.mkdir()
        (local / "local.py").write_text("private")
        with zipfile.ZipFile(io.BytesIO(post("export").content)) as z:
            self.assertNotIn("Test/private-ai/local.py", z.namelist())
            self.assertEqual(z.read("Test/app.py"), b"# edited")
