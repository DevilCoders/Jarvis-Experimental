"""Run a scratch SQL script against a fresh memory database with bounded output."""

import sqlite3
import time
from contextlib import closing

from fastapi import HTTPException
from pydantic import BaseModel, Field


class Script(BaseModel):
    sql: str = Field(min_length=1, max_length=30000)


def evaluate(data: Script):
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("PRAGMA temp_store=MEMORY")
        db.execute("PRAGMA max_page_count=500")
        db.setlimit(sqlite3.SQLITE_LIMIT_ATTACHED, 0)
        db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 65536)
        db.setlimit(sqlite3.SQLITE_LIMIT_COLUMN, 64)
        db.setlimit(sqlite3.SQLITE_LIMIT_EXPR_DEPTH, 60)
        db.setlimit(sqlite3.SQLITE_LIMIT_VDBE_OP, 25000)
        deadline = time.monotonic() + 2
        db.set_progress_handler(lambda: int(time.monotonic() > deadline), 500)

        def authorize(op, first, second, *args):
            if op in {
                sqlite3.SQLITE_ATTACH,
                sqlite3.SQLITE_DETACH,
                sqlite3.SQLITE_PRAGMA,
                sqlite3.SQLITE_CREATE_VTABLE,
                sqlite3.SQLITE_CREATE_TRIGGER,
            } or (
                op == sqlite3.SQLITE_FUNCTION
                and second in {"load_extension", "readfile", "writefile"}
            ):
                return sqlite3.SQLITE_DENY
            return sqlite3.SQLITE_OK

        db.set_authorizer(authorize)
        try:
            start = 0
            result = {}
            for i, ch in enumerate(data.sql + ";"):
                if ch != ";" or not sqlite3.complete_statement(
                    data.sql[start : i + 1] + (";" if i == len(data.sql) else "")
                ):
                    continue
                statement = data.sql[start : i + 1].strip()
                start = i + 1
                if not statement:
                    continue
                cursor = db.execute(statement)
                if cursor.description:
                    result = {
                        "columns": [d[0] for d in cursor.description],
                        "rows": [
                            [str(cell)[:300] for cell in row]
                            for row in cursor.fetchmany(100)
                        ],
                    }
            return {**result, "changes": db.total_changes}
        except (sqlite3.Error, MemoryError, OverflowError) as exc:
            raise HTTPException(
                422, "SQL failed or exceeded the sandbox limits. " + str(exc)[:140]
            ) from exc
