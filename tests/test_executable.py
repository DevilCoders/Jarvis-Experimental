import base64
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import wasmtime as wasm
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.extensions import Registry


class Executable(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        app = FastAPI()
        self.path = Path(folder) / "plugins.db"
        app.include_router(Registry(self.path).router)
        self.client = self.enterContext(TestClient(app))
        self.key = Ed25519PrivateKey.generate()
        self.example = json.loads(Path("examples/uppercase.json").read_text())

    def install(self, wat=None):
        data = self.example.copy()
        if wat:
            data["module"] = base64.b64encode(wasm.wat2wasm(wat)).decode()
        raw = json.dumps(data).encode()
        key = self.key.public_key().public_bytes_raw()
        encode = lambda b: base64.b64encode(b).decode()
        return self.client.post(
            "/api/plugins/install",
            params={"fingerprint": hashlib.sha256(key).hexdigest()},
            json={
                "payload": encode(raw),
                "public_key": encode(key),
                "signature": encode(self.key.sign(raw)),
            },
        )

    def invoke(self, manifest, text="hello 🌎"):
        return self.client.post(
            "/api/plugins/run",
            json={"id": manifest["id"], "digest": manifest["digest"], "text": text},
        )

    def test_transform_disable_and_replacement(self):
        self.assertEqual(
            base64.b64decode(self.example["module"]),
            wasm.wat2wasm(Path("examples/uppercase.wat").read_text()),
        )
        item = self.install().json()[0]
        self.assertNotIn("module", item)
        self.assertEqual(self.invoke(item).json(), {"text": "HELLO 🌎"})
        self.assertEqual(self.invoke(item, "Ж" * 5000).status_code, 422)
        self.example["version"] = "1.0.1"
        self.assertEqual(self.install().status_code, 200)
        self.assertEqual(self.invoke(item).status_code, 409)
        self.client.post(
            "/api/plugins/manage", json={"id": item["id"], "action": "disable"}
        )
        self.assertEqual(self.invoke(item).status_code, 404)

    def test_worker_rejects_untrusted_publisher(self):
        import sqlite3
        from contextlib import closing

        from backend.worker import worker_app

        self.install()
        with closing(sqlite3.connect(self.path)) as db:
            pack = json.loads(db.execute("SELECT envelope FROM plugins").fetchone()[0])
        with TestClient(worker_app(self.path.parent / "worker", "t" * 36, set())) as c:
            r = c.post(
                "/v1/transform",
                headers={"Authorization": "Bearer " + "t" * 36},
                json={"pack": pack, "text": "not approved"},
            )
            self.assertEqual(r.status_code, 403)

    def test_imports_and_memory_denied(self):
        for wat in [
            '(module (import "env" "read" (func)) (memory (export "memory") 1 1) (func (export "transform") (param i32) (result i32) i32.const 0))',
            '(module (memory (export "memory") 1 500) (func (export "transform") (param i32) (result i32) i32.const 0))',
        ]:
            self.assertEqual(self.install(wat).status_code, 422)

    def test_fuel_traps_and_output_limits(self):
        for body in [
            "(loop $forever (br $forever)) i32.const 0",
            "unreachable",
            "i32.const 8193",
        ]:
            item = self.install(
                '(module (memory (export "memory") 1 1) (func (export "transform") (param i32) (result i32) '
                + body
                + "))"
            ).json()[0]
            self.assertEqual(self.invoke(item).status_code, 422)
        self.assertEqual(self.invoke(self.install().json()[0]).status_code, 200)
