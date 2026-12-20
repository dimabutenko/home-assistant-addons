"""SQLite storage: one row per seen message (also the ones that are not counted, so they are not fetched again)."""
import sqlite3

SCHEMA = """
CREATE TABLE IF NOT EXISTS messages(
  user TEXT NOT NULL, msg_id TEXT NOT NULL, internal_ms INTEGER NOT NULL,
  direction TEXT,        -- 'in' / 'out'; NULL = seen but not counted
  alias TEXT, via TEXT,
  peer_addr TEXT, peer_domain TEXT,   -- in: the sender; out: the first recipient
  folder TEXT,           -- in: 'inbox' / 'spam' / 'trash' at first sight; out: 'sent'
  PRIMARY KEY(user, msg_id));
CREATE INDEX IF NOT EXISTS messages_alias ON messages(user, direction, alias, internal_ms);
CREATE TABLE IF NOT EXISTS state(user TEXT NOT NULL, alias TEXT NOT NULL, direction TEXT NOT NULL, since_ms INTEGER NOT NULL,
  PRIMARY KEY(user, alias, direction));
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
"""


class Store:
    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.executescript(SCHEMA)
        if "folder" not in [r[1] for r in self.db.execute("PRAGMA table_info(messages)")]:  # database of 0.1.0 / 0.1.1
            self.db.execute("ALTER TABLE messages ADD COLUMN folder TEXT")
            # before 0.1.2 spam and trash were excluded, so every stored message was not in them when first seen
            self.db.execute("UPDATE messages SET folder=CASE direction WHEN 'in' THEN 'inbox' WHEN 'out' THEN 'sent' END "
                            "WHERE direction IS NOT NULL")
            self.db.commit()

    def seen(self, user, msg_id):
        return self.db.execute("SELECT 1 FROM messages WHERE user=? AND msg_id=?", (user, msg_id)).fetchone() is not None

    def add(self, user, msg_id, internal_ms, direction, alias, via, peer_addr, peer_domain, folder=None):
        self.db.execute("INSERT OR IGNORE INTO messages VALUES(?,?,?,?,?,?,?,?,?)",
                        (user, msg_id, internal_ms, direction, alias, via, peer_addr, peer_domain, folder))

    def since(self, user, alias, direction):
        r = self.db.execute("SELECT since_ms FROM state WHERE user=? AND alias=? AND direction=?",
                            (user, alias, direction)).fetchone()
        return r[0] if r else None

    def set_since(self, user, alias, direction, ms):
        self.db.execute("INSERT INTO state VALUES(?,?,?,?) ON CONFLICT(user,alias,direction) DO UPDATE SET since_ms=excluded.since_ms",
                        (user, alias, direction, ms))

    def close(self):
        self.db.close()

    def commit(self):
        self.db.commit()

    def totals(self):
        """[(direction, user, alias, peer_domain, folder, count)] over counted messages."""
        return self.db.execute("SELECT direction, user, alias, peer_domain, folder, COUNT(*) FROM messages "
                               "WHERE direction IS NOT NULL GROUP BY direction, user, alias, peer_domain, folder").fetchall()

    def times(self, user):
        """[(direction, alias, peer_domain, folder, internal_ms)] of counted messages of one user, oldest first."""
        return self.db.execute("SELECT direction, alias, peer_domain, folder, internal_ms FROM messages "
                               "WHERE user=? AND direction IS NOT NULL ORDER BY internal_ms", (user,)).fetchall()

    def last_ms(self, user, alias, direction):
        # spam does not count as "mail arrived": it would hide that nobody writes to the old address any more
        r = self.db.execute("SELECT MAX(internal_ms) FROM messages WHERE user=? AND alias=? AND direction=? "
                            "AND COALESCE(folder,'') != 'spam'",
                            (user, alias, direction)).fetchone()
        return r[0] or 0

    def get_meta(self, k):
        r = self.db.execute("SELECT v FROM meta WHERE k=?", (k,)).fetchone()
        return r[0] if r else None

    def set_meta(self, k, v):
        self.db.execute("INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, v))
