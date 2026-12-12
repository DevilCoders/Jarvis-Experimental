"""Use only synthetic files in disposable directories. Never inspect a user's engine."""

import io
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.providers.hub import AIHub, Ask
from scripts import distribute, private_ai


class PrivateWorkspaceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="local engine ")
        self.addCleanup(temporary.cleanup)
        self.project = Path(temporary.name).resolve()
        self.root = self.project / "private-ai"
        self.config = self.root / "runtime.json"
        private_ai.initialize(self.project)

    def test_idle_launcher_preserves_edits_and_clears_ambient_runtime(self):
        with patch.dict(
            os.environ, JARVIS_PRIVATE_RUNTIME="other", JARVIS_PRIVATE_ARGS="[]"
        ):
            env = private_ai.private_environment(self.project)
        self.assertEqual(env["JARVIS_PRIVATE_ONLY"], "1")
        self.assertNotIn("JARVIS_PRIVATE_RUNTIME", env)
        self.assertNotIn("JARVIS_PRIVATE_ARGS", env)
        files = [
            self.config,
            self.root / "runtime/bridge.py",
            self.root / "weights/custom.format",
        ]
        for file in files:
            file.write_bytes(b"edited")
        private_ai.initialize(self.project)
        for file in files:
            self.assertEqual(file.read_bytes(), b"edited")
        with self.assertRaises(ValueError):
            private_ai.private_environment(self.project)

    async def test_only_local_child_receives_custom_weights(self):
        weights = self.root / "weights/synthetic.test"
        weights.write_bytes(b"fixture")
        bridge = self.root / "runtime/bridge.py"
        source = bridge.read_text(encoding="utf8")
        source = source.replace(
            'raise NotImplementedError("Connect your local weights loader here.")',
            'assert "JARVIS_SESSION" not in os.environ\n    return weights.read_bytes()',
        ).replace(
            'raise NotImplementedError("Connect your inference call here.")',
            'assert engine == b"fixture"\n    return "local " + messages[-1]["content"]',
        )
        bridge.write_text(source, encoding="utf8")
        config = {
            "entry": "runtime/bridge.py",
            "weights": "weights/synthetic.test",
            "args": [],
        }
        self.config.write_text(json.dumps(config))
        env = private_ai.private_environment(self.project)
        env["JARVIS_SESSION"] = "synthetic"
        with patch.dict(os.environ, env, clear=True):
            hub = AIHub(self.project / "test.db")
            try:
                self.assertTrue(hub.runtime_only and hub.private_only)
                self.assertNotIn(weights.name, str(hub.public()))
                response = await hub.ask(Ask(provider="private", text="test"))
                self.assertEqual(response["response"], "local test")
            finally:
                await hub.private.close()

    def test_unsafe_or_missing_paths_are_rejected(self):
        for changed in (
            {"entry": "../outside.py"},
            {"entry": "runtime/../runtime/bridge.py"},
            {"entry": "runtime/unknown.py"},
            {"entry": "C:/test.exe"},
            {"weights": "//server/data"},
            {"weights": "runtime"},
            {"weights": "weights/missing"},
            {"args": "--invalid"},
        ):
            settings = {**private_ai.DEFAULT, "entry": "runtime/bridge.py", **changed}
            self.config.write_text(json.dumps(settings))
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                private_ai.private_environment(self.project)

    def test_archives_and_staging_exclude_local_workspace(self):
        with self.assertRaisesRegex(ValueError, "Private AI"):
            distribute.verify({"app/Private-AI/runtime/bridge.py"}, "app", "")
        if not shutil.which("git"):
            self.skipTest("Git required for source archive test")

        def git(*args):
            env = {
                k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")
            }
            return subprocess.check_output(["git", *args], cwd=self.project, env=env)

        for name in (".gitignore", ".gitattributes"):
            shutil.copyfile(private_ai.ROOT / name, self.project / name)
        (self.root / "weights/proprietary.format").write_bytes(b"dummy")
        git("init", "-q")
        git("add", ".")
        self.assertEqual(git("ls-files", "--", "private-ai"), b"")
        # Even if the ignore rule is overridden, verify the second export guard
        # on dummy files in this isolated repository. No remote or commit.
        git("add", "--force", "--", "private-ai")
        tree = git("write-tree").decode().strip()
        with tarfile.open(fileobj=io.BytesIO(git("archive", tree))) as archive:
            self.assertIn(".gitignore", archive.getnames())
            self.assertFalse(any("private-ai" in path for path in archive.getnames()))
