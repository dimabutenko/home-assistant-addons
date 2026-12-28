"""Offline tests of the vikunja add-on files. Run: python tests/test_addon.py

Needs PyYAML and a POSIX sh (Git Bash is fine). Node (`node --check`) and nginx (`nginx -t`) are used when found.
No network, no Vikunja binary: run.sh is run against a fake `vikunja` and a fake `nginx`.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import yaml

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
SH = shutil.which("sh")
sys.path.insert(0, str(ROOT))
import ha_users  # noqa: E402


def sh_env(tmp):
    return dict(os.environ, DATA_DIR=(tmp / "data").as_posix(), RUN_DIR=(tmp / "run").as_posix(),
                APP_DIR=(tmp / "app").as_posix(), AUTOLOGIN_JS=(ROOT / "autologin.js").as_posix(),
                HA_USERS=(tmp / "helper.py").as_posix(), PYTHON=Path(sys.executable).as_posix(),
                NGINX_CONF="/dev/null", PATH=(tmp / "bin").as_posix() + os.pathsep + os.environ["PATH"])


def run_sh(options):
    """Run run.sh in temp dirs. options: dict written to options.json, or None (no file). Returns (rc, data, run, out)."""
    tmp = Path(tempfile.mkdtemp(prefix="vikunja-test-"))
    data, run, app, bin_ = tmp / "data", tmp / "run", tmp / "app", tmp / "bin"
    for d in (data, app, bin_):
        d.mkdir()
    (app / "vikunja").write_text('#!/bin/sh\n[ "$1" = user ] && echo "$@" >> "%s/calls"; exit 0\n' % tmp.as_posix())
    (tmp / "helper.py").write_text(
        "import os, pathlib\npathlib.Path(%r).write_text(os.environ['SHARED_PROJECT_ID'])\n" % str(tmp / "helper-env"))
    (bin_ / "nginx").write_text('#!/bin/sh\necho "env reg=$VIKUNJA_SERVICE_ENABLEREGISTRATION" > "%s/nginx-env"\nexit 0\n' % tmp.as_posix())
    for f in ((app / "vikunja"), (bin_ / "nginx")):
        f.chmod(0o755)
    if options is not None:
        (data / "options.json").write_text(json.dumps(options))
    p = subprocess.run([SH, str(ROOT / "run.sh")], env=sh_env(tmp), capture_output=True, text=True, timeout=60)
    return p.returncode, data, run, tmp, p.stdout + p.stderr


class Manifest(unittest.TestCase):
    cfg = yaml.safe_load((ROOT / "config.yaml").read_text())

    def test_keys(self):
        for k in ("name", "version", "slug", "description", "arch"):
            self.assertIn(k, self.cfg)
        self.assertEqual(self.cfg["slug"], "vikunja")
        self.assertTrue(self.cfg["ingress"])
        self.assertNotIn("privileged", self.cfg)
        self.assertNotIn("host_network", self.cfg)

    def test_changelog_matches_version(self):
        top = re.search(r"^## (\S+)", (ROOT / "CHANGELOG.md").read_text(), re.M).group(1)
        self.assertEqual(top, self.cfg["version"])

    def test_options_schema(self):
        self.assertEqual(set(self.cfg["options"]), set(self.cfg["schema"]))
        self.assertIs(self.cfg["options"]["autologin"], True)
        self.assertEqual(self.cfg["options"]["shared_project_id"], 1)
        self.assertEqual(self.cfg["schema"]["autologin"], "bool")
        tr = yaml.safe_load((ROOT / "translations" / "en.yaml").read_text())
        self.assertEqual(set(tr["configuration"]), set(self.cfg["options"]))

    def test_ingress_port_matches_nginx_and_watchdog(self):
        port = self.cfg["ingress_port"]
        self.assertIn("listen %d;" % port, (ROOT / "nginx.conf").read_text())
        self.assertIn(":%d" % port, self.cfg["watchdog"])

    def test_dockerfile_copies_exist_and_pinned(self):
        df = (ROOT / "Dockerfile").read_text()
        for m in re.finditer(r"^COPY (?!--from)(\S+) ", df, re.M):
            self.assertTrue((ROOT / m.group(1)).exists(), m.group(1))
        for m in re.finditer(r"^FROM (\S+)", df, re.M):
            self.assertIn("@sha256:", m.group(1))

    def test_images(self):
        from PIL import Image
        for f, size in (("icon.png", (128, 128)), ("logo.png", (250, 100))):
            with Image.open(ROOT / f) as im:
                self.assertEqual(im.size, size)


@unittest.skipUnless(SH, "needs sh")
class RunSh(unittest.TestCase):
    def test_autologin_on(self):
        for opts, shared in ((None, "1"), ({"autologin": True, "shared_project_id": 7}, "7"),
                             ({"shared_project_id": 0}, "0")):
            rc, data, run, tmp, out = run_sh(opts)
            self.assertEqual(rc, 0, out)
            self.assertEqual((tmp / "helper-env").read_text(), shared, out)
            self.assertEqual((run / "login.conf").read_text(), "")
            inj = (run / "inject.conf").read_text()
            self.assertTrue(inj.startswith("sub_filter '</head>' '<script>"))
            body = inj[len("sub_filter '</head>' '"):-len("';\n")]
            self.assertNotIn("'", body)
            self.assertEqual(body.count("$"), body.count("$http_x_ingress_path"))
            self.assertIn("reg=false", (tmp / "nginx-env").read_text())
            self.assertIn("auth_request /_owner;", (run / "owner.conf").read_text())
            self.assertIn(":3457;", (run / "email.conf").read_text())
            self.assertFalse((tmp / "calls").exists())  # no account before the first visit
            self.assertFalse((data / "autologin").exists())
            self.assertTrue((data / "secret").stat().st_size >= 64)
            shutil.rmtree(tmp)

    def test_autologin_off(self):
        rc, data, run, tmp, out = run_sh({"autologin": False})
        self.assertEqual(rc, 0, out)
        self.assertFalse((tmp / "helper-env").exists())
        self.assertFalse((tmp / "calls").exists())
        self.assertEqual((run / "login.conf").read_text().strip(), "return 404;")
        self.assertEqual((run / "inject.conf").read_text(), "")
        self.assertEqual((run / "owner.conf").read_text(), "")
        self.assertIn(":3456;", (run / "email.conf").read_text())
        self.assertIn("reg=true", (tmp / "nginx-env").read_text())
        shutil.rmtree(tmp)


class FakeVikunja(ha_users.Accounts):
    """Accounts against an in-memory Vikunja: users and shares instead of the CLI and the HTTP API."""

    def __init__(self, data_dir, users=None, shared_project=1):
        super().__init__(data_dir, "/app", "http://unused", shared_project)
        self.users = users if users is not None else {}  # name -> {id, password, name}
        self.shares = []
        self.emails = []  # (token, password) of email changes
        self.tasks = {}  # project id -> tasks
        self.deleted = []

    def cli(self, password, *args):
        if args[0] == "create":
            name, pw = args[2], args[6]
            if name in self.users:
                return "exists"
            uid = len(self.users) + 1
            self.users[name] = {"id": uid, "password": pw, "name": "", "inbox": uid}
        else:
            old = next(n for n, u in self.users.items() if str(u["id"]) == args[1])
            new = args[3]
            if new in self.users:
                return "exists"
            self.users[new] = self.users.pop(old)
        return None

    def request(self, method, path, body=None, token=None, agent=None):
        def ok(value, status=200):
            return status, Headers(), json.dumps(value).encode()
        if path == "/api/v2/login":
            user = self.users.get(body["username"])
            return ok({"token": body["username"]}) if user and user["password"] == body["password"] else ok({}, 403)
        if path == "/api/v1/user":
            u = self.users[token]
            return ok({"id": u["id"], "settings": {"name": u["name"], "week_start": 1,
                                                   "default_project_id": u.get("inbox", 0)}})
        if method == "GET" and path.endswith("/tasks"):
            return ok(self.tasks.get(int(path.split("/")[-2])))
        if method == "DELETE":
            self.deleted.append(path)
            self.users[token]["inbox"] = 0
            return ok({}, 204)
        if path.endswith("/user/settings/email"):
            self.emails.append((token, body))
            return ok({"message": "done"})
        if path == "/api/v1/user/settings/general":
            assert body["week_start"] == 1
            self.users[token]["name"] = body["name"]
            return ok({})
        self.shares.append((token, path, body["username"], body["permission"]))
        return ok({}, 201)


class Headers:
    def get_all(self, name):
        return ["vikunja_refresh_token=r; Path=/api/v2/user/token/refresh"]


class HaUsers(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="vikunja-users-"))
        self.addCleanup(shutil.rmtree, self.tmp)

    def test_fresh_install(self):
        v = FakeVikunja(str(self.tmp))
        v.sign_in("a" * 32, "dima", "Dima")
        v.sign_in("b" * 32, "veron", "Veron")
        v.sign_in("b" * 32, "veron", "Veron")
        self.assertEqual({n: u["name"] for n, u in v.users.items()}, {"dima": "Dima", "veron": "Veron"})
        self.assertEqual(v.state["owner"], "a" * 32)
        self.assertEqual(v.shares, [("dima", "/api/v1/projects/1/users", "veron", 0)])
        self.assertEqual(v.deleted, ["/api/v2/projects/2", "/api/v2/projects/2/permanent"])  # not the owner's
        self.assertNotIn("remove_inbox", v.state["users"]["b" * 32])

    def test_inbox_with_tasks_is_kept(self):
        v = FakeVikunja(str(self.tmp))
        v.tasks[2] = [{"id": 1}]
        v.sign_in("a" * 32, "dima", "Dima")
        v.sign_in("b" * 32, "veron", "Veron")
        self.assertEqual(v.deleted, [])

    def test_state_survives_restart(self):
        first = FakeVikunja(str(self.tmp))
        first.sign_in("a" * 32, "dima", "Dima")
        again = FakeVikunja(str(self.tmp), first.users)
        again.sign_in("a" * 32, "renamed-in-ha", "Dima")
        self.assertEqual(list(again.users), ["dima"])

    def test_takes_over_the_old_shared_account(self):
        (self.tmp / "autologin").write_text("AL_USER=homeassistant\nAL_PASS=abc\n")
        v = FakeVikunja(str(self.tmp), {"homeassistant": {"id": 1, "password": "abc", "name": ""}})
        v.sign_in("a" * 32, "dima", "Dima")
        self.assertEqual(v.users, {"dima": {"id": 1, "password": "abc", "name": "Dima"}})
        self.assertEqual(v.deleted, [])
        self.assertEqual((self.tmp / "autologin").read_text(), "AL_USER=dima\nAL_PASS=abc\n")
        self.assertEqual(v.shares, [])

    def test_interrupted_rename_is_finished(self):
        (self.tmp / "autologin").write_text("AL_USER=homeassistant\nAL_PASS=abc\n")
        (self.tmp / "ha_users.json").write_text(json.dumps({"owner": "a" * 32, "users": {"a" * 32: {
            "username": "homeassistant", "password": "abc", "rename_to": "dima", "rename_suffix": "aaaaaa"}}}))
        v = FakeVikunja(str(self.tmp), {"dima": {"id": 1, "password": "abc", "name": "Dima"}})
        v.sign_in("a" * 32, "dima", "Dima")
        self.assertEqual(list(v.users), ["dima"])
        self.assertNotIn("rename_to", v.state["users"]["a" * 32])

    def test_names(self):
        self.assertEqual(ha_users.username_from("Dima@Mail.com", "x", "ab"), "dima-mail.com")
        self.assertEqual(ha_users.username_from("bot-claude", "", "ab"), "claude")
        self.assertEqual(ha_users.username_from("", "\u0412\u0435\u0440\u0430", "abcdef0123"), "ha-abcdef01")
        v = FakeVikunja(str(self.tmp), {"veron": {"id": 1, "password": "other", "name": ""}})
        v.sign_in("abcdef0123", "veron", "Veron")
        self.assertIn("veron-abcdef", v.users)

    def test_email_change_gets_the_password(self):
        v = FakeVikunja(str(self.tmp))
        v.sign_in("a" * 32, "dima", "Dima")
        v.sign_in("b" * 32, "veron", "Veron")
        server = ha_users.make_server(v, 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

        def post(ha_id, data):
            url = "http://127.0.0.1:%d/api/v2/user/settings/email" % server.server_address[1]
            headers = {"X-Remote-User-Id": ha_id, "Authorization": "Bearer jwt"}
            try:
                with urllib.request.urlopen(urllib.request.Request(url, data, headers, method="PUT"), timeout=5) as r:
                    return r.status
            except urllib.error.HTTPError as e:
                return e.code
        self.assertEqual(post("b" * 32, b'{"new_email":"v@example.com","password":""}'), 200)
        self.assertEqual(v.emails, [("jwt", {"new_email": "v@example.com",
                                             "password": v.state["users"]["b" * 32]["password"]})])
        self.assertEqual(post("c" * 32, b'{"new_email":"c@example.com"}'), 403)  # no account
        self.assertEqual(post("b" * 32, b"[1]"), 400)
        self.assertEqual(post("b" * 32, b"not json"), 400)
        self.assertEqual(len(v.emails), 1)

    def test_http(self):
        v = FakeVikunja(str(self.tmp))
        server = ha_users.make_server(v, 0)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        url = "http://127.0.0.1:%d/_autologin" % server.server_address[1]

        def post(headers):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, b"{}", headers), timeout=5) as r:
                    return r.status, r.headers.get("Set-Cookie"), json.loads(r.read())
            except urllib.error.HTTPError as e:
                return e.code, None, None
        self.assertEqual(post({})[0], 403)
        self.assertEqual(post({"X-Remote-User-Id": "../x"})[0], 403)
        # UTF-8 bytes on the wire, as the Supervisor sends them
        name = "\u0414\u0438\u043c\u0430"
        status, cookie, body = post({"X-Remote-User-Id": "c" * 32, "X-Remote-User-Name": "dima",
                                     "X-Remote-User-Display-Name": name.encode().decode("latin-1")})
        self.assertEqual((status, body), (200, {"token": "dima"}))
        self.assertIn("vikunja_refresh_token", cookie)
        self.assertEqual(v.users["dima"]["name"], name)

        def may(method, ha_id):
            headers = {"X-Original-Method": method, "X-Remote-User-Id": ha_id}
            try:
                with urllib.request.urlopen(urllib.request.Request(url.replace("_autologin", "_owner"),
                                                                   headers=headers), timeout=5) as r:
                    return r.status
            except urllib.error.HTTPError as e:
                return e.code
        self.assertEqual([may("PUT", "c" * 32), may("PUT", "d" * 32), may("POST", ""), may("GET", "d" * 32)],
                         [200, 403, 403, 200])


@unittest.skipUnless(shutil.which("node"), "needs node")
class Script(unittest.TestCase):
    def test_syntax(self):
        subprocess.run(["node", "--check", str(ROOT / "autologin.js")], check=True)


@unittest.skipUnless(shutil.which("nginx") and SH, "needs nginx and sh")
class Nginx(unittest.TestCase):
    def test_config_with_both_fragment_sets(self):
        rc, data, run, tmp, out = run_sh(None)
        conf = (ROOT / "nginx.conf").read_text()
        for name, frag in (("on", None), ("off", ("return 404;\n", ""))):
            if frag:
                (run / "login.conf").write_text(frag[0])
                (run / "inject.conf").write_text(frag[1])
            t = tmp / name
            for d in ("temp", "logs"):
                (t / d).mkdir(parents=True)
            nginx_dir = Path(shutil.which("nginx")).resolve().parent
            mt = next((p for p in (nginx_dir / "conf" / "mime.types", Path("/etc/nginx/mime.types")) if p.exists()), None)
            if mt is None:
                self.skipTest("mime.types not found")
            shutil.copy(mt, t / "mime.types")
            c = conf.replace("/run/vikunja", run.as_posix()).replace("/run/nginx.pid", (t / "nginx.pid").as_posix()).replace("/dev/stderr", (t / "logs" / "error.log").as_posix())
            (t / "nginx.conf").write_text(c)
            p = subprocess.run(["nginx", "-t", "-p", str(t), "-c", str(t / "nginx.conf")], capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stderr)
        shutil.rmtree(tmp)


@unittest.skipUnless(shutil.which("nginx") and SH, "needs nginx and sh")
class ApiListener(unittest.TestCase):
    """Starts nginx with the real nginx.conf (ports and paths substituted) in front of a fake Vikunja."""

    @staticmethod
    def free_port():
        import socket
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            return s.getsockname()[1]

    def test_rules(self):
        import http.server
        import threading
        import time
        import urllib.error
        import urllib.request
        hits = []

        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                hits.append(self.path)
                self.send_response(200)
                self.send_header("Set-Cookie", "x=1")
                self.send_header("Content-Length", "2")
                self.end_headers()
                self.wfile.write(b"ok")
            do_PUT = do_POST = do_GET

            def log_message(self, *a):
                pass

        up = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=up.serve_forever, daemon=True).start()
        ingress, api = self.free_port(), self.free_port()
        tmp = Path(tempfile.mkdtemp(prefix="vikunja-api-"))
        for d in ("temp", "logs", "run"):
            (tmp / d).mkdir()
        (tmp / "run" / "login.conf").write_text("return 404;\n")
        (tmp / "run" / "inject.conf").write_text("")
        (tmp / "run" / "owner.conf").write_text("")
        (tmp / "run" / "email.conf").write_text("proxy_pass http://127.0.0.1:9;\n")
        nginx_dir = Path(shutil.which("nginx")).resolve().parent
        mt = next((p for p in (nginx_dir / "conf" / "mime.types", Path("/etc/nginx/mime.types")) if p.exists()), None)
        if mt is None:
            self.skipTest("mime.types not found")
        shutil.copy(mt, tmp / "mime.types")
        c = (ROOT / "nginx.conf").read_text()
        c = (c.replace("/run/vikunja", (tmp / "run").as_posix()).replace("/run/nginx.pid", (tmp / "nginx.pid").as_posix())
             .replace("/dev/stderr", (tmp / "logs" / "error.log").as_posix())
             .replace("listen 8099;", "listen %d;" % ingress).replace("listen 8100;", "listen %d;" % api)
             .replace("127.0.0.1:3456", "127.0.0.1:%d" % up.server_address[1]))
        (tmp / "nginx.conf").write_text(c)
        proc = subprocess.Popen(["nginx", "-p", str(tmp), "-c", str(tmp / "nginx.conf")])
        try:
            time.sleep(1.5)

            def call(path, method="GET", token=None):
                req = urllib.request.Request("http://127.0.0.1:%d%s" % (api, path), method=method,
                                             headers={"Authorization": token} if token else {})
                try:
                    r = urllib.request.urlopen(req, timeout=5)
                    return r.status, r.headers.get("Set-Cookie")
                except urllib.error.HTTPError as e:
                    return e.code, None
            tok = "Bearer tk_" + "ab12" * 10
            self.assertEqual(call("/api/v1/projects")[0], 401)
            self.assertEqual(call("/api/v1/projects", token="Bearer eyJhbGciOi.x.y")[0], 401)
            self.assertEqual(call("/api/v1/projects", token="Bearer tk_xyz")[0], 401)
            self.assertEqual(hits, [])
            self.assertEqual(call("/api/v1/projects", token=tok), (200, None))
            self.assertEqual(call("/api/v2/projects/1/tasks", "POST", tok)[0], 200)
            for p in ("/api/v2/login", "/api/v1/register", "/api/v1/tokens", "/api/v2/user/token/refresh",
                      "/api/v1/user/password/reset", "/api/v2/ws", "/api/v1/shares/abc/auth"):
                self.assertEqual(call(p, "POST", tok)[0], 403, p)
            self.assertEqual(call("/", token=tok)[0], 404)
            self.assertEqual(call("/_autologin", "POST", tok)[0], 404)
            self.assertEqual(len(hits), 2)
        finally:
            subprocess.run(["nginx", "-p", str(tmp), "-c", str(tmp / "nginx.conf"), "-s", "stop"], capture_output=True)
            proc.terminate()
            proc.wait(timeout=10)
            up.shutdown()
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
