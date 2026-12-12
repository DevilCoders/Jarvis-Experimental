import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.deploy import Change, Coordinator, Plan, Publish
from backend.worker import Target, worker_app


class Workers(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.project = self.home / "projects" / "Orbit"
        self.project.mkdir(parents=True)
        self.index = self.project / "index.html"
        self.index.write_text("Version one")
        self.plan = Plan(site="Orbit", workers=["EAST", "WEST"], paths=["index.html"])
        self.enterContext(
            patch.dict(
                os.environ,
                JARVIS_WORKERS=json.dumps(
                    {"EAST": "https://east.test", "WEST": "https://west.test"}
                ),
                JARVIS_WORKER_EAST_TOKEN="a" * 36,
                JARVIS_WORKER_WEST_TOKEN="b" * 36,
            )
        )
        self.apps = {
            f"{k}.test": worker_app(self.home / k, t * 36, set())
            for k, t in [("east", "a"), ("west", "b")]
        }
        self.fault = False
        self.calls = []

        async def handler(r):
            self.calls.append(r)
            if r.method == "GET":
                self.assertNotIn("authorization", r.headers)
                if self.fault and r.url.host == "west.test":
                    return httpx.Response(200, content=b"wrong")
            transport = httpx.ASGITransport(app=self.apps[r.url.host])
            return await transport.handle_async_request(r)

        self.transport = httpx.MockTransport(handler)
        self.ops = Coordinator(self.home, False, None, self.transport)

    async def publish(self, continuous=False):
        review = await self.ops.review(self.plan)
        return await self.ops.publish(
            Publish(
                **self.plan.model_dump(), proof=review["proof"], continuous=continuous
            )
        )

    def verify(self, expected):
        for app in self.apps.values():
            with TestClient(app) as c:
                r = c.get("/sites/Orbit/index.html")
                if expected is None:
                    self.assertEqual(r.status_code, 404)
                else:
                    self.assertEqual(r.text, expected)
                self.assertEqual(c.get("/sites/Orbit/weights.json").status_code, 422)
                self.assertEqual(
                    c.post("/v1/status", json={"site": "Orbit"}).status_code, 401
                )

    async def test_rollout_failure_and_recovery(self):
        first = await self.publish()
        self.verify("Version one")
        self.index.write_text("Version two")
        self.fault = True
        with self.assertRaisesRegex(HTTPException, "Previous revisions verified"):
            await self.publish()
        self.verify("Version one")
        self.fault = False
        second = await self.publish()
        self.assertNotEqual(first["revision"], second["revision"])
        self.verify("Version two")
        await self.ops.rollback(Change(site="Orbit", revision=second["revision"]))
        self.verify("Version one")

    async def test_review_race(self):
        review = await self.ops.review(self.plan)
        self.index.write_text("changed")
        with self.assertRaisesRegex(HTTPException, "Review again"):
            await self.ops.publish(
                Publish(**self.plan.model_dump(), proof=review["proof"])
            )
        self.verify(None)

    async def test_automatic_watch_restart_and_pause(self):
        await self.publish(True)
        self.index.write_text("New build")
        restarted = Coordinator(self.home, False, None, self.transport)
        await restarted.tick()
        self.verify("Version one")
        await restarted.tick()
        self.verify("New build")
        await restarted.pause(Target(site="Orbit"))
        self.index.write_text("No transfer")
        await restarted.tick()
        await restarted.tick()
        self.verify("New build")

    async def test_automatic_watch_blocks_changed_destinations(self):
        await self.publish(True)
        self.calls.clear()
        self.ops.pool.nodes["WEST"].url = "https://other.test"
        self.index.write_text("No transfer")
        await self.ops.tick()
        self.assertFalse(self.calls)
        self.assertFalse(self.ops.listing()["releases"][0]["continuous"])

    async def test_reject_unsafe_paths_and_network(self):
        locked = Coordinator(self.home, True, None, self.transport)
        self.assertFalse(locked.listing()["workers"])
        for bad in [
            "../index.html",
            "models/a.js",
            "private.bin",
            "weights.json",
            ".env",
        ]:
            with self.assertRaises(ValidationError):
                Plan(site="Orbit", workers=["EAST"], paths=["index.html", bad])
        self.index.write_text('<script src="missing.js"></script>')
        with self.assertRaises(HTTPException):
            await self.ops.review(self.plan)
        self.assertFalse(self.calls)

    async def test_only_reviewed_assets_published(self):
        (self.project / "extra.js").write_text("unselected")
        (self.project / "private.json").write_text("unselected")
        await self.publish()
        for call in self.calls:
            self.assertNotIn(b"unselected", call.content)
        self.assertNotIn("a" * 36, json.dumps(self.ops.listing()))
        self.verify("Version one")

    async def test_rearm_retains_rollback(self):
        await self.publish()
        self.index.write_text("Version two")
        await self.publish()
        rearmed = await self.publish(True)
        await self.ops.rollback(Change(site="Orbit", revision=rearmed["revision"]))
        self.verify("Version one")

    async def test_automatic_watch_pauses_on_failed_health(self):
        await self.publish(True)
        self.index.write_text("Version two")
        self.fault = True
        await self.ops.tick()
        await self.ops.tick()
        record = self.ops.listing()["releases"][0]
        self.assertFalse(record["continuous"])
        self.assertIn("Previous revisions verified", record["event"])
        self.verify("Version one")

    @unittest.skipIf(
        os.name == "nt", "Creating test symlinks requires Windows developer privileges"
    )
    async def test_normalize_profile_but_reject_redirected_project(self):
        alias = self.home / "alias"
        alias.symlink_to(self.home, target_is_directory=True)
        other = Coordinator(alias, False, None, self.transport)
        self.assertEqual(other.snapshot(self.plan).files["index.html"], "Version one")
        actual = self.home / "other"
        self.project.rename(actual)
        self.project.symlink_to(actual, target_is_directory=True)
        with self.assertRaises(HTTPException):
            other.snapshot(self.plan)

    async def test_invalid_key_blocks_entire_rollout(self):
        self.ops.pool.nodes["WEST"].token = "bad"
        with self.assertRaisesRegex(HTTPException, "401"):
            await self.publish()
        self.verify(None)
