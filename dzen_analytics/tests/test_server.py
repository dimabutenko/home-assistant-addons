import gzip
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "server"))
from server import LEASE_SECONDS, Conflict, Handler, Storage, ThreadingHTTPServer  # noqa: E402


def put(key, value, db="dzenanalytics"):
    return {"op": "put", "db": db, "key": key, "value": value}


class StorageTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.now = 0.0
        self.path = os.path.join(self.dir.name, "s.sqlite3")
        self.storage = Storage(self.path, clock=lambda: self.now)

    def tearDown(self):
        self.dir.cleanup()

    def conflict(self, reason, call, *args):
        with self.assertRaises(Conflict) as caught:
            call(*args)
        self.assertEqual(caught.exception.reason, reason)

    def test_stale_write_is_rejected_and_changes_nothing(self):
        self.assertEqual(self.storage.write("a", 0, [put("k", "1")]), 1)
        self.conflict("stale", self.storage.write, "b", 0, [put("k", "2")])
        self.assertEqual(self.storage.snapshot()["values"]["dzenanalytics"]["k"], "1")

    def test_failed_batch_is_rolled_back(self):
        with self.assertRaises(ValueError):
            self.storage.write("a", 0, [put("k", "1"), {"op": "nope"}])
        self.assertEqual((self.storage.rev(), self.storage.snapshot()["values"]), (0, {}))

    def test_data_survives_restart(self):
        self.storage.write("a", 0, [put("k", "1"), {"op": "local", "key": "dzen.theme", "value": "dark"}])
        again = Storage(self.path).snapshot()
        self.assertEqual((again["rev"], again["local"]), (1, {"dzen.theme": "dark"}))

    def test_delete_and_drop(self):
        self.storage.write("a", 0, [put("k", "1"), put("j", "1"), put("k", "1", "other")])
        self.storage.write("a", 1, [{"op": "del", "db": "dzenanalytics", "key": "j"}, {"op": "drop", "db": "other"}])
        self.assertEqual(self.storage.snapshot()["values"], {"dzenanalytics": {"k": "1"}})

    def test_migrated_only_after_real_data(self):
        self.storage.write("a", 0, [put("rates", "{}"), put("#transactions", "[]"), put("zenmoneyToken", "null")])
        self.assertFalse(self.storage.snapshot()["migrated"])
        self.storage.write("a", 1, [put("zenmoneyToken", '"t"')])
        self.storage.write("a", 2, [{"op": "drop", "db": "dzenanalytics"}])
        self.assertTrue(self.storage.snapshot()["migrated"])

    def test_lease(self):
        self.storage.lock("a", 0)
        self.conflict("locked", self.storage.lock, "b", 0)
        self.conflict("locked", self.storage.write, "b", 0, [])
        self.storage.write("a", 0, [put("k", "1")])
        self.storage.lock("a", 0)  # renewal by the holder
        self.storage.unlock("a")
        self.conflict("stale", self.storage.lock, "b", 0)
        self.storage.lock("b", 1)

    def test_lease_expires(self):
        self.storage.lock("a", 0)
        self.now = LEASE_SECONDS + 1
        self.storage.write("b", 0, [])


class HttpTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        Handler.storage = Storage(os.path.join(self.dir.name, "s.sqlite3"))
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.dir.cleanup()

    def post(self, body, headers):
        url = f"http://127.0.0.1:{self.server.server_port}/api/write"
        try:
            with urllib.request.urlopen(urllib.request.Request(url, body, headers)) as answer:
                return answer.status
        except urllib.error.HTTPError as error:
            error.close()
            return error.code

    def test_write_over_http(self):
        body = json.dumps({"session": "a", "base": 0, "ops": [put("k", "1")]}).encode()
        self.assertEqual(self.post(body, {}), 403)
        self.assertEqual(self.post(gzip.compress(body), {"X-Dzen-Storage": "1"}), 200)
        self.assertEqual(self.post(body, {"X-Dzen-Storage": "1"}), 409)


if __name__ == "__main__":
    unittest.main()
