import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import create_app
from backend.store import Store


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name)
        self.db = path / "jarvis.db"
        origin = "http://127.0.0.1:3210"
        self.client = self.enterContext(
            TestClient(
                create_app(path, origin),
                base_url=origin,
                headers={"X-Jarvis": "1", "Origin": origin},
            )
        )
        self.config = self.client.get("/api/init").json()["config"]
        self.flow = {
            "id": "briefing",
            "name": "Daily briefing",
            "steps": ["date", "time", "system_status"],
            "daily": "08:15",
        }
        self.config["workflows"] = [self.flow]

    def save(self):
        return self.client.put("/api/config", json=self.config).status_code

    def test_composed_output_and_pause(self):
        self.assertEqual(self.save(), 200)
        request = {"text": "Jarvis, run daily briefing!"}
        reply = self.client.post("/api/query", json=request).json()
        self.assertEqual(reply["method"], "workflow")
        self.assertRegex(reply["response"], r"Today is .+ The time is .+ CPU usage is")
        self.assertIsNone(reply["action"])
        self.config["rules"][1]["enabled"] = False
        self.assertEqual(self.save(), 200)
        self.assertEqual(
            self.client.post("/api/query", json=request).json()["method"], "unavailable"
        )
        self.assertIsNone(Store(self.db).claim_due(datetime(2026, 1, 1, 8, 15)))

    def test_block_actions_invalid_steps_and_collisions(self):
        self.assertEqual(self.save(), 200)
        for key in ["clear", "calculator", "browser", "wake", "nonexistent"]:
            self.flow["steps"] = [key]
            self.assertEqual(self.save(), 422)
        self.flow["steps"] = ["date"]
        self.config["workflows"].append(
            {**self.flow, "id": "another", "name": "DAILY BRIEFING!"}
        )
        self.assertEqual(self.save(), 422)
        self.assertEqual(
            Store(self.db).load().workflows[0].steps, ["date", "time", "system_status"]
        )

    def test_once_per_slot_across_clients_and_restart(self):
        self.assertEqual(self.save(), 200)
        now = datetime(2026, 1, 2, 8, 15)
        self.assertIsNone(Store(self.db).claim_due(now - timedelta(minutes=1)))
        with ThreadPoolExecutor(max_workers=2) as pool:
            result = list(pool.map(Store(self.db).claim_due, [now, now]))
        self.assertEqual(sum(r is not None for r in result), 1)
        self.assertIsNone(Store(self.db).claim_due(now))
        with patch("backend.main.datetime") as clock:
            clock.now.return_value = now + timedelta(days=1)
            due = self.client.post("/api/schedule", json={}).json()
            self.assertEqual(due["name"], self.flow["name"])
            self.assertIsNone(due["reply"]["action"])
            self.assertIsNone(self.client.post("/api/schedule", json={}).json())

    def test_old_configuration_remains_readable(self):
        self.assertEqual(self.save(), 200)
        old = Store(self.db).load().workflows[0]
        self.assertEqual(old.days, list(range(7)))
        self.assertFalse(old.schedule_paused)
        del self.config["workflows"]
        self.assertEqual(self.save(), 200)
        self.assertEqual(Store(self.db).load().workflows, [])

    def test_selected_days_and_schedule_only_pause(self):
        friday = datetime(2026, 1, 2, 8, 15)
        self.flow.update(days=[6, 4], schedule_paused=True)
        self.assertEqual(self.save(), 200)
        self.assertIsNone(Store(self.db).claim_due(friday))
        manual = self.client.post("/api/query", json={"text": "run daily briefing"})
        self.assertEqual(manual.json()["method"], "workflow")
        self.flow["schedule_paused"] = False
        self.assertEqual(self.save(), 200)
        store = Store(self.db)
        self.assertEqual(store.load().workflows[0].days, [4, 6])
        self.assertIsNotNone(store.claim_due(friday))
        self.assertIsNone(store.claim_due(friday + timedelta(days=1)))
        self.assertIsNotNone(store.claim_due(friday + timedelta(days=2)))
        self.assertIsNone(store.claim_due(friday + timedelta(days=3)))

    def test_invalid_days_cannot_overwrite_saved_workflows(self):
        self.assertEqual(self.save(), 200)
        for days in ([], [1, 1], [-1], [7], [True], ["1"]):
            self.flow["days"] = days
            self.assertEqual(self.save(), 422)
        self.assertEqual(Store(self.db).load().workflows[0].days, list(range(7)))
