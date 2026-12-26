#!/usr/bin/env python3
"""Storage server of the DzenAnalytics add-on (see ../ARCHITECTURE.md)."""
import gzip
import json
import os
import sqlite3
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# A hidden browser tab may run its timers only once a minute, so the lease outlives two such periods.
LEASE_SECONDS = 150
MAX_BODY = 256 * 1024 * 1024


class Conflict(Exception):
    def __init__(self, reason, rev):
        super().__init__(reason)
        self.reason = reason
        self.rev = rev


class Storage:
    def __init__(self, path, clock=time.monotonic):
        self.path = path
        self.clock = clock
        self.mutex = threading.Lock()
        self.lease = None  # (session, expires)
        with self.mutex:
            db = self._connect()
            with db:
                db.execute("CREATE TABLE IF NOT EXISTS kv (db TEXT, key TEXT, value TEXT, PRIMARY KEY (db, key))")
                db.execute("CREATE TABLE IF NOT EXISTS local (key TEXT PRIMARY KEY, value TEXT)")
                db.execute("CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, rev INTEGER, migrated INTEGER)")
                db.execute("INSERT OR IGNORE INTO state VALUES (1, 0, 0)")
            db.close()

    def _connect(self):
        return sqlite3.connect(self.path)

    def _state(self, db):
        return db.execute("SELECT rev, migrated FROM state WHERE id = 1").fetchone()

    def _holder(self):
        if self.lease and self.lease[1] > self.clock():
            return self.lease[0]
        return None

    def rev(self):
        with self.mutex:
            db = self._connect()
            try:
                return self._state(db)[0]
            finally:
                db.close()

    def snapshot(self):
        with self.mutex:
            db = self._connect()
            try:
                rev, migrated = self._state(db)
                values = {}
                for name, key, value in db.execute("SELECT db, key, value FROM kv"):
                    values.setdefault(name, {})[key] = value
                local = dict(db.execute("SELECT key, value FROM local"))
                return {"rev": rev, "migrated": bool(migrated), "values": values, "local": local}
            finally:
                db.close()

    def write(self, session, base, ops):
        """Apply all operations or none. Returns the new revision."""
        with self.mutex:
            db = self._connect()
            try:
                with db:
                    rev, migrated = self._state(db)
                    if base != rev:
                        raise Conflict("stale", rev)
                    if self._holder() not in (None, session):
                        raise Conflict("locked", rev)
                    for op in ops:
                        migrated = self._apply(db, op) or migrated
                    db.execute("UPDATE state SET rev = ?, migrated = ? WHERE id = 1", (rev + 1, int(migrated)))
                return rev + 1
            finally:
                db.close()

    @staticmethod
    def _apply(db, op):
        """Run one operation. Returns True if it stored a token or transactions."""
        kind = op["op"]
        if kind == "put":
            db.execute("INSERT OR REPLACE INTO kv VALUES (?, ?, ?)", (op["db"], op["key"], op["value"]))
            return op["key"] in ("zenmoneyToken", "#transactions") and op["value"] not in ("null", '""', "[]")
        if kind == "del":
            db.execute("DELETE FROM kv WHERE db = ? AND key = ?", (op["db"], op["key"]))
        elif kind == "drop":
            db.execute("DELETE FROM kv WHERE db = ?", (op["db"],))
        elif kind == "local" and op["value"] is None:
            db.execute("DELETE FROM local WHERE key = ?", (op["key"],))
        elif kind == "local":
            db.execute("INSERT OR REPLACE INTO local VALUES (?, ?)", (op["key"], op["value"]))
        else:
            raise ValueError("unknown operation")
        return False

    def lock(self, session, base):
        """Take or renew the lease. A new lease needs an up to date page."""
        with self.mutex:
            db = self._connect()
            try:
                rev = self._state(db)[0]
            finally:
                db.close()
            holder = self._holder()
            if holder not in (None, session):
                raise Conflict("locked", rev)
            if holder is None and base != rev:
                raise Conflict("stale", rev)
            self.lease = (session, self.clock() + LEASE_SECONDS)
            return rev

    def unlock(self, session):
        with self.mutex:
            if self.lease and self.lease[0] == session:
                self.lease = None


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    storage = None

    def log_message(self, *args):
        pass  # nginx logs the requests

    def reply(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/health":
            self.reply(200, {"mode": "server"})
        elif self.path == "/api/rev":
            self.reply(200, {"rev": self.storage.rev()})
        elif self.path == "/api/snapshot":
            self.reply(200, self.storage.snapshot())
        else:
            self.reply(404, {"error": "not found"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            self.close_connection = True
            return self.reply(413, {"error": "too large"})
        raw = self.rfile.read(length)
        # A custom header cannot be sent by a foreign site without a CORS preflight, which is never granted.
        if self.headers.get("X-Dzen-Storage") != "1":
            return self.reply(403, {"error": "forbidden"})
        try:
            # Recognized by content: a proxy on the way may unpack a body and keep or drop its header.
            if raw[:2] == b"\x1f\x8b":
                raw = gzip.decompress(raw)
            data = json.loads(raw)
            if self.path == "/api/write":
                self.reply(200, {"rev": self.storage.write(data["session"], data["base"], data["ops"])})
            elif self.path == "/api/lock":
                self.reply(200, {"rev": self.storage.lock(data["session"], data["base"])})
            elif self.path == "/api/unlock":
                self.storage.unlock(data["session"])
                self.reply(200, {})
            else:
                self.reply(404, {"error": "not found"})
        except Conflict as conflict:
            self.reply(409, {"reason": conflict.reason, "rev": conflict.rev})
        except (KeyError, TypeError, ValueError, OSError):
            self.reply(400, {"error": "bad request"})


def main():
    data = os.environ.get("DATA_DIR", "/data")
    Handler.storage = Storage(os.path.join(data, "storage.sqlite3"))
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8098
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
