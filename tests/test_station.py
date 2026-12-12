import io
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import create_app


class Workbench(unittest.TestCase):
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
        with zipfile.ZipFile(io.BytesIO(post("export").content)) as z:
            self.assertEqual(z.read("Test/app.py"), b"# edited")
