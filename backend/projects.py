"""Managed project folders. Never expose a filesystem root supplied by a client."""

import hashlib
import io
import os
import re
import sqlite3
import tempfile
import threading
import time
import zipfile
from contextlib import closing
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field

NAME = r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,55}$"
TEXT = {
    ".py",
    ".js",
    ".ts",
    ".tsx",
    ".jsx",
    ".html",
    ".css",
    ".md",
    ".txt",
    ".json",
    ".toml",
    ".yaml",
    ".yml",
    ".sql",
    ".csv",
    ".xml",
    ".rs",
    ".go",
    ".java",
    ".c",
    ".h",
    ".cpp",
    ".cs",
    ".vue",
    ".sh",
    ".ps1",
}
TEMPLATES = {
    "web": {
        "index.html": '<!doctype html>\n<html lang="en"><title>My dashboard</title>\n<style>body{background:#031826;color:#41eaff;font:20px system-ui;padding:3rem}</style>\n<h1>Mission control</h1>\n<p>Your project is ready.</p>\n</html>\n'
    },
    "python": {
        "app.py": 'def greet(name):\n    return f"Hello, {name}!"\n\n\nif __name__ == "__main__":\n    print(greet("world"))\n',
        "test_app.py": 'import unittest\nfrom app import greet\n\n\nclass HelloTest(unittest.TestCase):\n    def test_name(self):\n        self.assertEqual(greet("Ada"), "Hello, Ada!")\n',
    },
    "empty": {},
}


class Project(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(pattern=NAME)


class New(Project):
    template: Literal["web", "python", "empty"] = "empty"


class File(Project):
    path: str = Field(min_length=1, max_length=180)


class Save(File):
    base: str = Field(pattern=r"^([a-f0-9]{64})?$")
    text: str = Field(max_length=300000)


def allowed(name: str) -> bool:
    return (
        bool(re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9._ -]{0,89}", name))
        and not name.endswith((" ", "."))
        and not re.fullmatch(r"(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?", name)
    )


def resolve(root: Path, request: Project):
    if not allowed(request.name):
        raise HTTPException(422, "Unsupported project name.")
    parts = [request.name]
    if isinstance(request, File):
        names = request.path.split("/")
        if (
            len(names) > 10
            or not all(allowed(n) for n in names)
            or Path(names[-1]).suffix.lower() not in TEXT
            or any(
                n.lower() in {"node_modules", "__pycache__", "models", "weights"}
                for n in names
            )
        ):
            raise HTTPException(422, "Use a supported text file in the project.")
        parts.extend(names)
    current = root
    for part in parts:
        current = current / part
        if (
            current.is_symlink()
            or getattr(current, "is_junction", lambda: False)()
            or current.resolve() != current
        ):
            raise HTTPException(403, "Links cannot be opened.")
    return current


def read(path: Path):
    if not path.is_file() or path.stat().st_nlink != 1 or path.stat().st_size > 300000:
        raise HTTPException(422, "Select a regular text file under 300 KB.")
    try:
        raw = path.read_bytes()
        if b"\0" in raw:
            raise ValueError()
        return {"text": raw.decode("utf8"), "base": hashlib.sha256(raw).hexdigest()}
    except ValueError:
        raise HTTPException(422, "Expected UTF-8 text.")


def routes(folder: Path):
    root = (folder / "projects").resolve()
    root.mkdir(exist_ok=True, parents=True)
    guard = threading.RLock()
    dbfile = folder / "checkpoints.db"
    with closing(sqlite3.connect(dbfile)) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY,project TEXT,file TEXT,stamp REAL,content TEXT)"
        )
    router = APIRouter(prefix="/api/projects")

    @router.get("")
    def projects():
        return sorted(
            x.name
            for x in root.iterdir()
            if x.is_dir() and re.fullmatch(NAME, x.name) and not x.is_symlink()
        )

    @router.post("/create")
    def create(data: New):
        with guard:
            directory = resolve(root, data)
            if directory.exists():
                raise HTTPException(409, "Choose a different project name.")
            directory.mkdir()
            for name, text in {
                **TEMPLATES[data.template],
                "README.md": "# " + data.name + "\n",
            }.items():
                (directory / name).write_text(text, encoding="utf-8")
        return data.name

    @router.post("/files")
    def files(data: Project):
        directory = resolve(root, data)
        if not directory.is_dir():
            raise HTTPException(404, "Unknown project")
        found = []
        for current, folders, names in os.walk(directory, followlinks=False):
            here = Path(current)
            folders[:] = [
                f
                for f in folders
                if allowed(f)
                and not (here / f).is_symlink()
                and f.lower()
                not in {"node_modules", "__pycache__", "models", "weights"}
                and not getattr(here / f, "is_junction", lambda: False)()
                and len(here.relative_to(directory).parts) < 9
            ]
            for name in names:
                if Path(name).suffix.lower() in TEXT and allowed(name):
                    rel = (here / name).relative_to(directory).as_posix()
                    if (
                        len(rel) <= 180
                        and not (here / name).is_symlink()
                        and (here / name).is_file()
                    ):
                        found.append(rel)
                if len(found) > 1500:
                    raise HTTPException(413, "Project exceeds 1500 files.")
        return sorted(found)

    @router.post("/read")
    def load(data: File):
        with guard, closing(sqlite3.connect(dbfile)) as db:
            path = resolve(root, data)
            result = read(path)
            result["versions"] = [
                {"id": i, "stamp": s}
                for i, s in db.execute(
                    "SELECT id,stamp FROM versions WHERE project=? AND file=? ORDER BY id DESC",
                    (data.name, data.path),
                )
            ]
            return result

    @router.post("/history/{version}")
    def history(version: int, data: File):
        with closing(sqlite3.connect(dbfile)) as db:
            row = db.execute(
                "SELECT content FROM versions WHERE project=? AND file=? AND id=?",
                (data.name, data.path, version),
            ).fetchone()
            if not row:
                raise HTTPException(404, "Checkpoint unavailable")
            return row[0]

    @router.post("/save")
    def save(data: Save):
        with guard, closing(sqlite3.connect(dbfile)) as db, db:
            path = resolve(root, data)
            if len(data.text.encode()) > 300000 or "\0" in data.text:
                raise HTTPException(422, "Use UTF-8 text under 300 KB.")
            if not (root / data.name).is_dir():
                raise HTTPException(404, "Create a project first.")
            before = read(path) if path.exists() else {"base": ""}
            if before["base"] != data.base:
                raise HTTPException(
                    409, "File changed. Reload and review before saving."
                )
            if data.base:
                db.execute(
                    "INSERT INTO versions(project,file,stamp,content) VALUES (?,?,?,?)",
                    (data.name, data.path, time.time(), before["text"]),
                )
                db.execute(
                    "DELETE FROM versions WHERE id IN (SELECT id FROM versions WHERE project=? AND file=? ORDER BY id DESC LIMIT -1 OFFSET 20)",
                    (data.name, data.path),
                )
            path.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
                tmp.write(data.text.encode())
            try:
                os.replace(tmp.name, path)
            finally:
                Path(tmp.name).unlink(missing_ok=True)
        return load(data)

    @router.post("/export")
    def export(data: Project):
        stream = io.BytesIO()
        total = 0
        with guard, zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as z:
            for name in files(data):
                path = resolve(root, File(name=data.name, path=name))
                body = read(path)["text"]
                total += len(body.encode())
                if total > 16_000_000:
                    raise HTTPException(413, "Project exceeds export limit.")
                z.writestr(data.name + "/" + name, body)
        return Response(stream.getvalue(), media_type="application/zip")

    return router
