"""Content-addressed site releases with reviewed destinations and supervised updates."""

import asyncio
import json
import sqlite3
import time
from contextlib import closing

from fastapi import APIRouter, HTTPException
from pydantic import Field

from . import projects
from .pool import Pool, Selection
from .worker import Asset, Bundle, Digest, Target, digest


class Plan(Selection, Target):
    paths: list[Asset] = Field(min_length=1, max_length=32)


class Publish(Plan):
    proof: Digest
    continuous: bool = False


class Change(Target):
    revision: Digest


class Coordinator:
    def __init__(self, folder, private_only, registry, transport=None):
        self.pool = Pool(private_only, registry, transport)
        # Normalize the trusted profile first (including Windows short names).
        # The projects directory and all descendants must still be real paths.
        self.root = folder.resolve() / "projects"
        self.db = folder / "deployments.db"
        self.lock = asyncio.Lock()
        self.pending = {}
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS deployments(site TEXT PRIMARY KEY,record TEXT NOT NULL)"
            )
        self.router = APIRouter(prefix="/api/operations")
        self.router.get("")(self.listing)
        self.router.post("/check")(self.pool.check)
        self.router.post("/batch")(self.pool.batch)
        self.router.post("/review")(self.review)
        self.router.post("/publish")(self.publish)
        self.router.post("/pause")(self.pause)
        self.router.post("/rollback")(self.rollback)

    def listing(self):
        with closing(sqlite3.connect(self.db)) as db:
            records = [
                json.loads(row[0])
                for row in db.execute("SELECT record FROM deployments ORDER BY site")
            ]
        return {
            "workers": {name: n.url for name, n in self.pool.nodes.items()},
            "issue": self.pool.issue,
            "releases": records,
        }

    def store(self, record, message):
        record.update(event=message, at=int(time.time() * 1000))
        site = record["plan"]["site"]
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute(
                "INSERT OR REPLACE INTO deployments VALUES(?,?)",
                (site, json.dumps(record)),
            )
        self.pending.pop(site, None)
        return record

    def snapshot(self, plan):
        try:
            if self.root.is_symlink() or self.root.resolve() != self.root.absolute():
                raise ValueError()
            if len(set(plan.paths)) != len(plan.paths):
                raise ValueError()
            files = {}
            for name in plan.paths:
                f = projects.File(name=plan.site, path=name)
                files[name] = projects.read(projects.resolve(self.root, f))["text"]
            return Bundle(site=plan.site, files=files)
        except (HTTPException, OSError, ValueError, AssertionError) as exc:
            raise HTTPException(
                422,
                "Check index.html, selected top-level files, local stylesheet and script links, sizes and permissions.",
            ) from exc

    async def inspect(self, plan, bundle):
        nodes = self.pool.select(plan)
        states = await asyncio.gather(*(n.status(plan.site) for n in nodes))
        previous = {n.name: s.active for n, s in zip(nodes, states, strict=True)}
        destinations = {n.name: n.url for n in nodes}
        meta = {
            "plan": plan.model_dump(),
            "revision": bundle.revision,
            "previous": previous,
            "destinations": destinations,
        }
        return {
            **meta,
            "proof": digest(meta),
            "sizes": {p: len(s.encode()) for p, s in bundle.files.items()},
        }

    async def review(self, plan: Plan):
        bundle = await asyncio.to_thread(self.snapshot, plan)
        return await self.inspect(plan, bundle)

    async def switch_all(self, nodes, site, old, new, expected_body=None):
        changed = []

        async def change(n, prior, value):
            result = await n.request(
                "/v1/switch", {"site": site, "expected": prior, "revision": value}
            )
            if "active" not in result or result["active"] != value:
                raise HTTPException(502, "Unexpected activation result.")

        try:
            for n in nodes:
                before, after = old[n.name], new[n.name]
                if before != after:
                    changed.append(n)
                    await change(n, before, after)
                if after is not None:
                    revision, body = await n.request("/sites/" + site + "/index.html")
                    if (
                        revision != after
                        or not body
                        or (expected_body is not None and body != expected_body)
                    ):
                        raise HTTPException(
                            502, f"{n.name} · site health check failed."
                        )
        except (HTTPException, asyncio.CancelledError) as exc:
            uncertain = []
            for n in reversed(changed):
                try:
                    current = (await n.status(site)).active
                    if current != old[n.name]:
                        await change(n, new[n.name], old[n.name])
                    if (await n.status(site)).active != old[n.name]:
                        uncertain.append(n.name)
                except HTTPException:
                    uncertain.append(n.name)
            if isinstance(exc, asyncio.CancelledError):
                raise
            reason = (
                "Check worker states for " + ", ".join(uncertain)
                if uncertain
                else "Previous revisions verified."
            )
            raise HTTPException(502, f"{exc.detail} {reason}") from exc

    async def launch(self, plan, bundle, info, continuous):
        nodes = self.pool.select(plan)

        async def stage(n):
            result = await n.request("/v1/stage", bundle.model_dump())
            if result.get("revision") != bundle.revision:
                raise HTTPException(502, f"{n.name} · staging digest mismatch.")

        await asyncio.gather(*(stage(node) for node in nodes))
        latest = {w: bundle.revision for w in plan.workers}
        await self.switch_all(
            nodes,
            plan.site,
            info["previous"],
            latest,
            bundle.files["index.html"].encode(),
        )
        record = {**info, "continuous": continuous, "live": latest}
        # Re-arming a watch on an unchanged release must retain its rollback point.
        for saved in self.listing()["releases"]:
            if (
                saved["plan"]["site"] == plan.site
                and not saved.get("reverted")
                and saved["destinations"] == info["destinations"]
                and saved["live"] == info["previous"] == latest
            ):
                record["previous"] = saved["previous"]
        return self.store(record, "Published and verified")

    async def publish(self, change: Publish):
        async with self.lock:
            plan = Plan.model_validate(
                change.model_dump(exclude={"proof", "continuous"})
            )
            bundle = await asyncio.to_thread(self.snapshot, plan)
            info = await self.inspect(plan, bundle)
            if info["proof"] != change.proof:
                raise HTTPException(409, "The files or workers changed. Review again.")
            return await self.launch(plan, bundle, info, change.continuous)

    def current(self, change):
        for record in self.listing()["releases"]:
            if (
                record["plan"]["site"] == change.site
                and record["revision"] == change.revision
            ):
                return record
        raise HTTPException(409, "Refresh to see the latest release.")

    async def pause(self, change: Target):
        async with self.lock:
            for record in self.listing()["releases"]:
                if record["plan"]["site"] == change.site:
                    record["continuous"] = False
                    return self.store(record, "Automatic publishing paused")
            raise HTTPException(404, "Unknown deployment.")

    def bound(self, record):
        plan = Plan.model_validate(record["plan"])
        nodes = self.pool.select(plan)
        if {n.name: n.url for n in nodes} != record["destinations"]:
            raise HTTPException(409, "Worker destinations changed. Review again.")
        return plan, nodes

    async def rollback(self, change: Change):
        async with self.lock:
            record = self.current(change)
            if record.get("reverted"):
                raise HTTPException(409, "Already rolled back.")
            plan, nodes = self.bound(record)
            record["continuous"] = False
            self.store(record, "Automatic publishing paused")
            await self.switch_all(nodes, plan.site, record["live"], record["previous"])
            record.update(live=record["previous"], reverted=True)
            return self.store(record, "Rolled back")

    async def tick(self):
        async with self.lock:
            for record in self.listing()["releases"]:
                if not record["continuous"]:
                    continue
                try:
                    plan, _nodes = self.bound(record)
                    bundle = await asyncio.to_thread(self.snapshot, plan)
                    if bundle.revision == record["revision"]:
                        self.pending.pop(plan.site, None)
                        continue
                    if self.pending.get(plan.site) != bundle.revision:
                        self.pending[plan.site] = bundle.revision
                        continue
                    info = await self.inspect(plan, bundle)
                    if info["previous"] != record["live"]:
                        raise HTTPException(
                            409, "A worker was changed outside this deployment."
                        )
                    await self.launch(plan, bundle, info, True)
                except (ValueError, HTTPException) as exc:
                    record["continuous"] = False
                    self.store(
                        record,
                        "Paused · " + str(getattr(exc, "detail", "Invalid plan")),
                    )

    async def watch(self):
        while True:
            await asyncio.sleep(4)
            await self.tick()
