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

# Settings every Home Assistant user keeps for themselves: keys of a database and keys of localStorage.
# Everything else is shared. A shared value is the default of a user who has no own one.
PERSONAL_KEYS = frozenset({
    "userOwner", "membersShowForeign", "includeOffBalance", "calibration", "hideAmounts",
    "displaySettings", "dashboardLayout", "columnWidths", "diffModes", "accountsView", "quickSettings",
    "headerNav", "headerNavIconsOnly", "headerNavIconWidth", "filterMemory", "activeSavedViewId",
})
PERSONAL_LOCAL = frozenset({
    "dzen.theme", "dzen.lightScheme", "dzen.darkScheme", "dzen.customLight", "dzen.customDark",
    "dzenanalytics:tour",
})
PERSONAL_LOCAL_PREFIX = "lastOperationAccount:"
# No default: every user says once who they are in the Zenmoney account.
NOT_INHERITED = "userOwner"


def is_personal(op):
    if op["op"] in ("put", "del"):
        return op["key"] in PERSONAL_KEYS
    if op["op"] == "local":
        return op["key"] in PERSONAL_LOCAL or op["key"].startswith(PERSONAL_LOCAL_PREFIX)
    return False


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
                # db is "" for localStorage; a NULL value hides the shared default from this user.
                db.execute("CREATE TABLE IF NOT EXISTS personal (user TEXT, db TEXT, key TEXT, value TEXT, "
                           "PRIMARY KEY (user, db, key))")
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

    def snapshot(self, user=None):
        with self.mutex:
            db = self._connect()
            try:
                rev, migrated = self._state(db)
                values = {}
                for name, key, value in db.execute("SELECT db, key, value FROM kv"):
                    values.setdefault(name, {})[key] = value
                local = dict(db.execute("SELECT key, value FROM local"))
                if user:
                    for own in values.values():
                        own.pop(NOT_INHERITED, None)
                    rows = db.execute("SELECT db, key, value FROM personal WHERE user = ?", (user,))
                    for name, key, value in rows:
                        target = values.setdefault(name, {}) if name else local
                        if value is None:
                            target.pop(key, None)
                        else:
                            target[key] = value
                return {"rev": rev, "migrated": bool(migrated), "values": values, "local": local}
            finally:
                db.close()

    def write(self, session, base, ops, user=None):
        """Apply all operations or none. Returns the revision the page has now.

        Personal settings of a known user neither need an up to date page nor change the revision: one user's view
        never makes another user's page stale, and the last write of a key wins."""
        with self.mutex:
            db = self._connect()
            try:
                with db:
                    rev, migrated = self._state(db)
                    shared = []
                    for op in ops:
                        if user and is_personal(op):
                            self._apply_personal(db, user, op)
                        else:
                            shared.append(op)
                    if ops and not shared:
                        # Not the current revision: a stale page must still notice that it is stale.
                        return base
                    if base != rev:
                        raise Conflict("stale", rev)
                    if self._holder() not in (None, session):
                        raise Conflict("locked", rev)
                    for op in shared:
                        migrated = self._apply(db, op) or migrated
                    db.execute("UPDATE state SET rev = ?, migrated = ? WHERE id = 1", (rev + 1, int(migrated)))
                return rev + 1
            finally:
                db.close()

    @staticmethod
    def _apply_personal(db, user, op):
        name = "" if op["op"] == "local" else op["db"]
        value = None if op["op"] == "del" else op["value"]
        db.execute("INSERT OR REPLACE INTO personal VALUES (?, ?, ?, ?)", (user, name, op["key"], value))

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
            db.execute("DELETE FROM personal WHERE db = ?", (op["db"],))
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
    seen_users = set()

    def user(self):
        """The Home Assistant user. Ingress sets the header and removes one sent by the browser."""
        user = self.headers.get("X-Remote-User-Id")
        if user and user not in self.seen_users:
            self.seen_users.add(user)
            # Header bytes are read as Latin-1, the name is UTF-8.
            name = self.headers.get("X-Remote-User-Display-Name") or self.headers.get("X-Remote-User-Name") or user
            print(f"Home Assistant user: {name.encode('latin-1').decode('utf-8', 'replace')!r}", flush=True)
        return user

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
            self.reply(200, self.storage.snapshot(self.user()))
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
                self.reply(200, {"rev": self.storage.write(data["session"], data["base"], data["ops"], self.user())})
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
