"""Sign-in helper: one Vikunja account per Home Assistant user (behind nginx `POST /_autologin`).

It also fills in the generated password when a user changes their email in the panel.

The identity comes from the headers that Supervisor ingress sets and that a client cannot forge. The first person
who signs in owns the installation; on an existing install that person takes over the old shared account.
Everyone after gets an own account with read access to the shared project, without a personal "Inbox": only the
owner creates projects (nginx asks `GET /_owner` before it passes a request that could create one).
Listens on localhost only. State with the generated passwords: $DATA_DIR/ha_users.json (mode 600).
"""
import http.server
import json
import os
import re
import secrets
import subprocess
import sys
import threading
import urllib.error
import urllib.request

READ_ONLY = 0
USER_ID = re.compile(r"[0-9A-Za-z-]{1,64}")
EMAIL_PATH = re.compile(r"/api/v[12]/user/settings/email/?")


def log(level, message):
    print("%s: %s" % (level, message), file=sys.stderr, flush=True)


class Failure(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def username_from(ha_name, display_name, ha_id):
    """A Vikunja user name from the Home Assistant login, else the display name, else the user id."""
    for source in (ha_name, display_name):
        name = re.sub(r"[^a-z0-9._-]+", "-", (source or "").lower()).strip("-._")
        # "bot-..." and "link-share-N" are reserved by Vikunja
        name = re.sub(r"^(bot-|link-share-)+", "", name)
        if name:
            return name[:100]
    return "ha-" + ha_id[:8].lower()


class Accounts:
    def __init__(self, data_dir, app_dir, api, shared_project):
        self.path = os.path.join(data_dir, "ha_users.json")
        self.legacy = os.path.join(data_dir, "autologin")
        self.binary = os.path.join(app_dir, "vikunja")
        self.api = api.rstrip("/")
        self.shared_project = shared_project
        self.lock = threading.Lock()
        self.state = {"owner": None, "users": {}}
        if os.path.exists(self.path):
            with open(self.path, encoding="utf-8") as f:
                self.state = json.load(f)

    # --- storage -------------------------------------------------------------

    def write(self, path, text):
        tmp = path + ".tmp"
        with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8",
                       newline="\n") as f:
            f.write(text)
        os.replace(tmp, path)

    def save(self):
        self.write(self.path, json.dumps(self.state, indent=1))

    def legacy_credentials(self):
        """The shared account of versions before 0.3.0, or None."""
        if not os.path.exists(self.legacy):
            return None
        with open(self.legacy, encoding="utf-8") as f:
            values = dict(line.strip().split("=", 1) for line in f if "=" in line)
        return (values["AL_USER"], values["AL_PASS"]) if "AL_USER" in values and "AL_PASS" in values else None

    # --- Vikunja -------------------------------------------------------------

    def request(self, method, path, body=None, token=None, agent=None):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        if agent:
            headers["User-Agent"] = agent
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.api + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read()
        except OSError as e:
            raise Failure("Vikunja is not reachable: %s" % e)

    def login(self, record, agent=None):
        status, headers, body = self.request(
            "POST", "/api/v2/login",
            {"username": record["username"], "password": record["password"], "long_token": True}, agent=agent)
        if status == 200:
            return json.loads(body)["token"], headers.get_all("Set-Cookie") or [], body
        raise Failure("sign-in of '%s' failed (HTTP %d)" % (record["username"], status),
                      429 if status == 429 else 502)

    def cli(self, password, *args):
        """Run a `vikunja user ...` command; returns None on success, else its output without the password."""
        p = subprocess.run([self.binary, "user", *args], capture_output=True, text=True, errors="replace",
                           timeout=120)
        if p.returncode == 0:
            return None
        out = (p.stdout + p.stderr).strip()
        return out.replace(password, "***") if password else out

    # --- accounts ------------------------------------------------------------

    def create(self, username, ha_id):
        """Create a local account; a taken name gets a suffix. Returns its record."""
        password = secrets.token_hex(24)
        for name in (username, "%s-%s" % (username, ha_id[:6].lower())):
            error = self.cli(password, "create", "-u", name, "-e", name + "@vikunja.local", "-p", password)
            if error is None:
                log("INFO", "Vikunja account '%s' created." % name)
                return {"username": name, "password": password}
        raise Failure("creating the account '%s' failed: %s" % (username, error))

    def take_over(self, username, ha_id):
        """Turn the old shared account into the owner's: same account, new user name."""
        old_name, password = self.legacy_credentials()
        record = {"username": old_name, "password": password}
        if username != old_name:
            record["rename_to"] = username
            record["rename_suffix"] = ha_id[:6].lower()
        return record

    def rename(self, record):
        """Finish a pending rename of the owner account; safe to repeat after an interrupted one."""
        old_name, password = record["username"], record["password"]
        names = (record["rename_to"], "%s-%s" % (record["rename_to"], record["rename_suffix"]))
        for name in names:
            try:
                self.login({"username": name, "password": password})
                break  # already renamed
            except Failure as e:
                if e.status == 429:
                    raise
        else:
            token = self.login(record)[0]
            status, _, body = self.request("GET", "/api/v1/user", token=token)
            if status != 200:
                raise Failure("reading the old account failed (HTTP %d)" % status)
            user_id = str(json.loads(body)["id"])
            for name in names:
                # "-a default" keeps the avatar setting: without the flag the command clears it
                error = self.cli(password, "update", user_id, "-u", name, "-e", name + "@vikunja.local",
                                 "-a", "default")
                if error is None:
                    break
            else:
                raise Failure("renaming the account '%s' failed: %s" % (old_name, error))
        record["username"] = name
        del record["rename_to"], record["rename_suffix"]
        # keeps the credentials file of earlier versions usable
        self.write(self.legacy, "AL_USER=%s\nAL_PASS=%s\n" % (name, password))
        log("INFO", "Account '%s' is now '%s' (owner)." % (old_name, name))

    def account(self, ha_id, ha_name, display_name):
        """The record of this Home Assistant user, created on the first visit."""
        record = self.state["users"].get(ha_id)
        if record is None:
            username = username_from(ha_name, display_name, ha_id)
            if self.state["owner"] is None:
                record = self.take_over(username, ha_id) if self.legacy_credentials() else self.create(username, ha_id)
                self.state["owner"] = ha_id
                log("INFO", "'%s' is the owner of this installation." % username)
            else:
                record = self.create(username, ha_id)
                record["remove_inbox"] = True
            self.state["users"][ha_id] = record
            self.save()
        if "rename_to" in record:
            self.rename(record)
            self.save()
        return record

    def share(self, ha_id, record):
        """Give a user other than the owner read access to the shared project (once)."""
        project = self.shared_project
        if not project or ha_id == self.state["owner"] or record.get("shared") == project:
            return
        token = self.login(self.state["users"][self.state["owner"]])[0]
        status, _, body = self.request("PUT", "/api/v1/projects/%d/users" % project,
                                       {"username": record["username"], "permission": READ_ONLY}, token=token)
        if status not in (200, 201, 409):  # 409: already has access
            raise Failure("sharing project %d with '%s' failed (HTTP %d)" % (project, record["username"], status))
        record["shared"] = project
        self.save()

    def remove_inbox(self, record, token):
        """Delete the "Inbox" that Vikunja makes for every account (once, only while it has no tasks)."""
        if not record.get("remove_inbox"):
            return
        status, _, body = self.request("GET", "/api/v1/user", token=token)
        if status != 200:
            raise Failure("reading the settings failed (HTTP %d)" % status)
        project = json.loads(body)["settings"].get("default_project_id")
        if project:
            status, _, body = self.request("GET", "/api/v1/projects/%d/tasks" % project, token=token)
            if status != 200:
                raise Failure("reading the Inbox failed (HTTP %d)" % status)
            if not json.loads(body):
                # first into the trash, then out of it: nothing is left to restore
                for path in ("/api/v2/projects/%d" % project, "/api/v2/projects/%d/permanent" % project):
                    status, _, _ = self.request("DELETE", path, token=token)
                    if status not in (200, 204):
                        raise Failure("deleting the Inbox of '%s' failed (HTTP %d)" % (record["username"], status))
        del record["remove_inbox"]
        self.save()

    def may_create_projects(self, ha_id):
        return bool(ha_id) and ha_id == self.state["owner"]

    def change_email(self, ha_id, method, path, body, token):
        """The panel's email change: the user does not know the password, so put in the one of their account."""
        record = self.state["users"].get(ha_id)
        if record is None:
            raise Failure("no account for this Home Assistant user", 403)
        status, _, reply = self.request(method, path, {"new_email": body.get("new_email"),
                                                       "password": record["password"]}, token=token)
        return status, reply

    def set_name(self, record, token, display_name):
        """Copy the Home Assistant display name when it changed there."""
        if not display_name or record.get("name") == display_name:
            return
        status, _, body = self.request("GET", "/api/v1/user", token=token)
        if status != 200:
            raise Failure("reading the settings failed (HTTP %d)" % status)
        settings = json.loads(body)["settings"]
        settings["name"] = display_name
        status, _, _ = self.request("POST", "/api/v1/user/settings/general", settings, token=token)
        if status != 200:
            raise Failure("setting the name failed (HTTP %d)" % status)
        record["name"] = display_name
        self.save()

    def sign_in(self, ha_id, ha_name, display_name, agent=None):
        """Returns (response body of the Vikunja login, its Set-Cookie headers)."""
        with self.lock:
            record = self.account(ha_id, ha_name, display_name)
            token, cookies, body = self.login(record, agent)
            # A missing name or share, or a leftover Inbox, must not keep the person out: log it and retry at the next sign-in.
            for step in (lambda: self.set_name(record, token, display_name), lambda: self.share(ha_id, record),
                         lambda: self.remove_inbox(record, token)):
                try:
                    step()
                except Failure as e:
                    log("WARNING", str(e))
            return body, cookies


def header(headers, name):
    """Header values are UTF-8; http.server decodes them as Latin-1."""
    return (headers.get(name) or "").encode("latin-1").decode("utf-8", "replace").strip()


def make_server(accounts, port):
    class Handler(http.server.BaseHTTPRequestHandler):
        def reply(self, status, body, cookies=()):
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            for cookie in cookies:
                self.send_header("Set-Cookie", cookie)
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            """nginx auth_request: may this visitor send the original request (which could create a project)?"""
            if self.path != "/_owner":
                return self.reply(404, b"")
            reading = self.headers.get("X-Original-Method") in ("GET", "HEAD", "OPTIONS")
            self.reply(200 if reading or accounts.may_create_projects(header(self.headers, "X-Remote-User-Id"))
                       else 403, b"")

        def change_email(self, ha_id):
            try:
                length = int(self.headers.get("Content-Length") or 0)
                if not 0 < length <= 10000:
                    raise Failure("bad request", 400)
                body = json.loads(self.rfile.read(length))
                if not isinstance(body, dict):
                    raise Failure("bad request", 400)
                token = (self.headers.get("Authorization") or "").partition(" ")[2]
                status, reply = accounts.change_email(ha_id, self.command, self.path, body, token)
            except ValueError:
                return self.reply(400, b'{"message":"bad request"}')
            except Failure as e:
                log("ERROR", "email change: %s" % e)
                return self.reply(e.status, b'{"message":"changing the email failed, see the add-on log"}')
            self.reply(status, reply)

        def do_PUT(self):
            """The email change of API v2 (v1 uses POST)."""
            if not EMAIL_PATH.fullmatch(self.path):
                return self.reply(404, b"")
            self.do_POST()

        def do_POST(self):
            ha_id = header(self.headers, "X-Remote-User-Id")
            if not USER_ID.fullmatch(ha_id):
                return self.reply(403, b'{"message":"no Home Assistant user"}')
            if EMAIL_PATH.fullmatch(self.path):
                return self.change_email(ha_id)
            try:
                body, cookies = accounts.sign_in(ha_id, header(self.headers, "X-Remote-User-Name"),
                                                 header(self.headers, "X-Remote-User-Display-Name"),
                                                 self.headers.get("User-Agent"))
            except Exception as e:
                log("ERROR", "sign-in: %s" % e)
                return self.reply(getattr(e, "status", 502), b'{"message":"sign-in failed, see the add-on log"}')
            self.reply(200, body, cookies)

        def log_message(self, *args):
            pass

    return http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)


def main():
    env = os.environ
    accounts = Accounts(env.get("DATA_DIR", "/data"), env.get("APP_DIR", "/app/vikunja"),
                        env.get("VIKUNJA_API", "http://127.0.0.1:3456"), int(env.get("SHARED_PROJECT_ID", "1")))
    make_server(accounts, int(env.get("HA_USERS_PORT", "3457"))).serve_forever()


if __name__ == "__main__":
    main()
