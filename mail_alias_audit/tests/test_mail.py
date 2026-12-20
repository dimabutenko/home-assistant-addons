"""Run from the add-on folder: python tests/test_mail.py   (no network, no Google libraries)."""
import sys
import tempfile
import threading
import http.server
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from mail_audit import main as mm, metrics, parse  # noqa: E402
from mail_audit.store import Store  # noqa: E402

A = "old@butenko.by"
B = "other@butenko.by"


def msg(headers, labels=("INBOX",), ms=1000):
    return {"labelIds": list(labels), "internalDate": str(ms),
            "payload": {"headers": [{"name": k, "value": v} for k, v in headers]}}


class Classify(unittest.TestCase):
    def test_delivered_to(self):
        m = msg([("From", "Bob <bob@Example.COM>"), ("Delivered-To", A), ("To", "someone@x.org")])
        self.assertEqual(parse.classify(m, {A}), ("in", A, "delivered", ""))  # Bcc / forward: not in To but delivered here

    def test_x_original_to(self):
        self.assertEqual(parse.classify(msg([("X-Original-To", A.upper())]), {A})[:2], ("in", A))

    def test_to_cc_fallback(self):
        m = msg([("To", "Name <%s>, z@x.org" % A)])
        self.assertEqual(parse.classify(m, {A}), ("in", A, "tocc", ""))
        self.assertEqual(parse.classify(msg([("Cc", B)]), {A, B})[:2], ("in", B))

    def test_sent_from_alias_is_outgoing(self):
        m = msg([("From", "Me <%s>" % A.upper()), ("To", "Bob <bob@x.org>, c@y.org")], labels=("SENT",))
        self.assertEqual(parse.classify(m, {A}), ("out", A, "from", ""))
        self.assertEqual(parse.recipient_addr(parse.header_map(m)), "bob@x.org")

    def test_sent_to_alias_from_new_address_and_drafts_are_not_counted(self):
        m = msg([("From", "me@new.com"), ("To", A), ("Delivered-To", A)], labels=("SENT",))
        self.assertEqual(parse.classify(m, {A}), (None, None, "", "outgoing-other"))
        self.assertEqual(parse.classify(msg([("From", A)], labels=("DRAFT",)), {A}), (None, None, "", "draft"))

    def test_no_match(self):
        self.assertEqual(parse.classify(msg([("To", "z@x.org")]), {A}), (None, None, "", "no-match"))

    def test_sender(self):
        h = parse.header_map(msg([("From", '"Bob" <Bob@Example.COM>')]))
        self.assertEqual(parse.sender_domain(h), "example.com")
        self.assertEqual(parse.sender_addr(h), "bob@example.com")
        self.assertEqual(parse.sender_domain(parse.header_map(msg([]))), "unknown")


class Fake:
    def __init__(self, messages):
        self.messages, self.queries, self.flags, self.gets = messages, [], [], 0

    def ids(self, q, spam_trash=False):
        self.queries.append(q)
        self.flags.append(spam_trash)
        out = "in:sent" in q and not "-in:sent" in q
        return [k for k, m in self.messages.items() if ("SENT" in m["labelIds"]) == out]

    def headers(self, mid, names):
        self.gets += 1
        return self.messages[mid]


class Poll(unittest.TestCase):
    def test_dedupe_state_and_direction(self):
        with tempfile.TemporaryDirectory() as d:
            st = Store(str(Path(d) / "m.sqlite"))
            box = Fake({"1": msg([("From", "a@x.org"), ("Delivered-To", A)], ms=5000),
                        "2": msg([("To", "z@x.org")], ms=6000),
                        "3": msg([("From", A), ("To", "q@y.org")], labels=("SENT",), ms=7000)})
            now = 10 * 86400 * 1000
            self.assertEqual(mm.poll_user(box, st, "u@new.com", [A], 86400 * 1000, now), (3, 2))
            self.assertTrue(any(q.startswith("from:%s in:sent" % A) for q in box.queries))
            self.assertIn("after:%d" % ((now - 86400 * 1000) // 1000), box.queries[0])
            self.assertEqual(mm.poll_user(box, st, "u@new.com", [A], 86400 * 1000, now + 900000), (0, 0))  # nothing re-fetched
            self.assertEqual(box.gets, 3)
            self.assertIn("after:%d" % ((now - mm.OVERLAP_MS) // 1000), box.queries[2])
            self.assertEqual(sorted(st.totals()), [("in", "u@new.com", A, "x.org", "inbox", 1), ("out", "u@new.com", A, "y.org", "sent", 1)])
            self.assertEqual(st.last_ms("u@new.com", A, "in"), 5000)
            self.assertEqual(st.last_ms("u@new.com", A, "out"), 7000)
            self.assertEqual(st.last_ms("u@new.com", B, "in"), 0)
            self.assertEqual(box.flags, [True, False, True, False, True, False][:len(box.flags)])  # spam/trash only for incoming
            st.close()

    def test_folder_at_first_sight_and_last_ms_ignores_spam(self):
        with tempfile.TemporaryDirectory() as d:
            st = Store(str(Path(d) / "m.sqlite"))
            box = Fake({"1": msg([("From", "a@x.org"), ("Delivered-To", A)], labels=("INBOX",), ms=1000),
                        "2": msg([("From", "a@x.org"), ("Delivered-To", A)], labels=("TRASH",), ms=2000),
                        "3": msg([("From", "b@x.org"), ("Delivered-To", A)], labels=("SPAM", "UNREAD"), ms=3000),
                        "4": msg([("From", "c@x.org"), ("Delivered-To", A)], labels=("CATEGORY_UPDATES",), ms=500)})  # archived
            mm.poll_user(box, st, "u", [A], 86400 * 1000, 10 * 86400 * 1000)
            self.assertEqual(sorted(f for _, _, _, _, f, _ in st.totals()), ["inbox", "spam", "trash"])
            self.assertEqual(dict((f, c) for _, _, _, _, f, c in st.totals()), {"inbox": 2, "spam": 1, "trash": 1})
            self.assertEqual(st.last_ms("u", A, "in"), 2000)  # spam (3000) is not "mail arrived"
            st.close()

    def test_migration_of_an_old_database_and_reread(self):
        import sqlite3
        with tempfile.TemporaryDirectory() as d:
            path = str(Path(d) / "m.sqlite")
            db = sqlite3.connect(path)  # schema of 0.1.1: no folder column
            db.executescript("CREATE TABLE messages(user TEXT NOT NULL, msg_id TEXT NOT NULL, internal_ms INTEGER NOT NULL, "
                             "direction TEXT, alias TEXT, via TEXT, peer_addr TEXT, peer_domain TEXT, PRIMARY KEY(user, msg_id));"
                             "INSERT INTO messages VALUES('u','1',5000,'in','%s','delivered','a@x.org','x.org');"
                             "INSERT INTO messages VALUES('u','2',6000,'out','%s','from','q@y.org','y.org');"
                             "INSERT INTO messages VALUES('u','3',7000,NULL,NULL,'no-match','','');" % (A, A))
            db.commit()
            db.close()
            st = Store(path)
            self.assertEqual(sorted(st.totals()), [("in", "u", A, "x.org", "inbox", 1), ("out", "u", A, "y.org", "sent", 1)])
            st.set_since("u", A, "in", 9 * 86400 * 1000)
            box = Fake({"1": msg([("From", "a@x.org"), ("Delivered-To", A)], ms=5000),
                        "9": msg([("From", "n@x.org"), ("Delivered-To", A)], labels=("TRASH",), ms=4000)})
            now = 10 * 86400 * 1000
            self.assertEqual(mm.poll_user(box, st, "u", [A], 5 * 86400 * 1000, now, reread=True), (1, 1))  # only the new id fetched
            self.assertIn("after:%d" % ((now - 5 * 86400 * 1000) // 1000), box.queries[0])  # since ignored on re-read
            self.assertEqual(dict((t[4], t[5]) for t in st.totals() if t[0] == "in"), {"inbox": 1, "trash": 1})
            st.close()


class Key(unittest.TestCase):
    def test_pasted_json_with_line_breaks_and_file(self):
        pasted = '{ "type": "service_account",\n "client_email": "sa@p.iam", "private_key": "-----BEGIN-----\\nabc\\n-----END-----\\n" }'
        self.assertEqual(mm.load_key({"key_json": pasted, "key_file": "x"})["client_email"], "sa@p.iam")
        self.assertIsNone(mm.load_key({"key_json": "not json", "key_file": "x"}))
        self.assertIsNone(mm.load_key({"key_json": '{"client_email": "a"}', "key_file": "x"}))  # no private_key
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "k.json"
            f.write_text(pasted, encoding="utf-8")
            self.assertEqual(mm.load_key({"key_json": "", "key_file": "x"}, str(f))["client_email"], "sa@p.iam")
        self.assertIsNone(mm.load_key({"key_json": "", "key_file": "missing.json"}, "nonexistent.json"))


class Metrics(unittest.TestCase):
    def test_backfill_hourly_with_leading_zero(self):
        h = metrics.HOUR_MS
        rows = [("in", A, "x.org", "inbox", 2 * h + 5), ("in", A, "x.org", "inbox", 4 * h), ("out", A, "y.org", "sent", h),
                ("in", A, "x.org", "spam", 3 * h)]
        out = metrics.backfill(rows, 0, 5 * h, "u")
        recv = [l for l in out if l.startswith("mailalias_received_by_folder_total") and 'folder="inbox"' in l]
        self.assertEqual(sum('folder="spam"' in l for l in out), 6)
        vals = [int(l.split("} ")[1].split()[0]) for l in recv]
        self.assertEqual(vals, [0, 0, 0, 1, 2, 2])
        self.assertTrue(recv[0].endswith(" 0") and recv[-1].endswith(" %d" % (5 * h)))
        self.assertEqual(sum(l.startswith('mailalias_sent_total{user="u",alias="%s",recipient_domain="y.org"}' % A) for l in out), 6)

    def test_live_lines(self):
        out = metrics.live([("in", "u", A, "x.org", "inbox", 3), ("in", "u", A, "x.org", "spam", 1), ("out", "u", A, "y.org", "sent", 2)], {"u": [A, B]},
                           {("in", "u", A): 7000, ("out", "u", A): 9000}, {"u": 1}, {"u": 99}, 100)
        text = "\n".join(out)
        self.assertIn('mailalias_received_by_folder_total{user="u",alias="%s",sender_domain="x.org",folder="inbox"} 3' % A, text)
        self.assertIn('mailalias_received_by_folder_total{user="u",alias="%s",sender_domain="x.org",folder="spam"} 1' % A, text)
        self.assertIn('mailalias_sent_total{user="u",alias="%s",recipient_domain="y.org"} 2' % A, text)
        self.assertIn('mailalias_last_received_timestamp_seconds{user="u",alias="%s"} 7' % A, text)
        self.assertIn('mailalias_last_sent_timestamp_seconds{user="u",alias="%s"} 9' % A, text)
        self.assertIn('mailalias_last_sent_timestamp_seconds{user="u",alias="%s"} 0' % B, text)  # silent alias is visible
        self.assertIn('mailalias_poll_ok{user="u"} 1', text)

    def test_push(self):
        got = []

        class H(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                got.append((self.path, self.rfile.read(int(self.headers["Content-Length"]))))
                self.send_response(204)
                self.end_headers()

            def log_message(self, *a):
                pass
        srv = http.server.HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        metrics.push("http://127.0.0.1:%d/" % srv.server_port, ["a{x=\"1\"} 1"] * 5, chunk=2)
        srv.shutdown()
        self.assertEqual(len(got), 3)
        self.assertEqual(got[0][0], "/api/v1/import/prometheus")


if __name__ == "__main__":
    unittest.main()
