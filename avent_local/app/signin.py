"""Sign-in page: fetch the camera credentials with the user's Baby Monitor+ account.

The only part of the add-on that talks to the cloud, and only when the user signs in. The account password
is kept in memory until the emailed code is entered; it is never stored or logged, and neither is the session.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import threading
import time
import urllib.request
from pathlib import Path

import aiohttp
import tinytuya
from aiohttp import web
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.serialization import load_pem_public_key

from aventproxy.api import PhilipsAventAPI, TuyaAPIError, new_device_id
from aventproxy.region import api_url, api_url_for_host, hosts_from_domain, is_wrong_data_center, login_candidates
from entities import LULLABY_BIZ_CODE

log = logging.getLogger("avent_local")
# Its debug lines carry cloud answers; they are redacted, but stay out of the log anyway.
logging.getLogger("aventproxy").setLevel(logging.INFO)

# The Supervisor's ingress proxy. The add-on uses the host network, so everyone else must be refused.
INGRESS_PROXY = "172.30.32.2"
PENDING_S = 600
CREDENTIALS = ("device_id", "local_key", "p2p_password", "uid")


class SignInError(Exception):
    """A message for the page."""


def load(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except ValueError:
        log.error("The saved sign-in is damaged; sign in again")
        return {}


def save(path: Path, document: dict) -> None:
    temporary = path.with_suffix(".tmp")
    with open(os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as handle:
        json.dump(document, handle)
    temporary.replace(path)


def apply(options: dict, saved: dict) -> dict:
    """The options with the signed-in camera on top; a camera_host typed by the user wins."""
    if not saved.get("local_key"):
        return options
    merged = dict(options)
    merged.update({key: saved.get(key, "") for key in CREDENTIALS})
    merged["camera_host"] = options.get("camera_host") or saved.get("camera_host", "")
    return merged


def find_host(device_id: str) -> str:
    """The camera's address from its LAN broadcasts, or empty."""
    try:
        return tinytuya.find_device(device_id).get("ip") or ""
    except OSError as error:
        log.warning("Cannot search the network for the camera: %s", error)
        return ""


def encrypt_password(password: str, pb_key: str) -> str:
    """As aventproxy does it with pycryptodome: RSA PKCS#1 v1.5 over the MD5 hex."""
    import hashlib

    pem = f"-----BEGIN PUBLIC KEY-----\n{pb_key}\n-----END PUBLIC KEY-----".encode()
    digest = hashlib.md5(password.encode()).hexdigest().encode()
    return load_pem_public_key(pem).encrypt(digest, padding.PKCS1v15()).hex()


class SignIn:
    """One sign-in at a time: login, emailed code, camera choice."""

    def __init__(self, path: Path, http=None, api_class=PhilipsAventAPI):
        self.path = path
        self.http = http
        self.api_class = api_class
        self.forget()

    def forget(self) -> None:
        self.api = None
        self.email = self.password = self.uid = ""
        self.cameras: list[dict] = []
        self.started = 0.0

    def _check_pending(self) -> None:
        if not self.api or time.monotonic() - self.started > PENDING_S:
            self.forget()
            raise SignInError("The sign-in expired. Start again.")

    async def _password(self) -> tuple[str, str]:
        """A fresh token and the password encrypted for it; each call needs its own."""
        token = await self.api.get_rsa_token(self.email)
        return encrypt_password(self.password, token["pbKey"]), token["token"]

    async def start(self, email: str, password: str, country: str) -> dict:
        self.forget()
        if not email or not password:
            raise SignInError("Enter the email and the password.")
        device_id = load(self.path).get("phone_device_id") or new_device_id()
        for data_center, calling_code in login_candidates(country.strip().upper()):
            self.api = self.api_class(
                self.http, api_url=api_url(data_center), country_code=calling_code, device_id=device_id
            )
            self.email, self.password, self.started = email.strip(), password, time.monotonic()
            try:
                try:
                    result = await self.api.login_password(self.email, *await self._password())
                except TuyaAPIError as error:
                    if error.code != "MFA_NEED_SEND_CODE":
                        raise
                    await self.api.trigger_mfa(self.email, *await self._password())
                    return {"step": "code"}
            except TuyaAPIError as error:
                if is_wrong_data_center(error.code):
                    continue
                self.forget()
                raise
            return await self._signed_in(result)
        self.forget()
        raise SignInError("No data center accepted the account. Check the email and the country.")

    async def code(self, code: str) -> dict:
        self._check_pending()
        if not self.password:
            raise SignInError("The code was already used. Reload the page and start again.")
        encrypted, token = await self._password()
        result = await self.api.login_password(self.email, encrypted, token, mfa_code=code.strip())
        return await self._signed_in(result)

    async def _signed_in(self, result: dict) -> dict:
        self.password = ""
        self.api.sid = result["sid"]
        host = hosts_from_domain(result.get("domain")).get("api_host")
        if host:
            self.api.api_url = api_url_for_host(host)
        self.uid = result.get("uid", "")
        self.cameras = []
        for device in await self.api.discover_cameras():
            if dev_id := device.get("devId") or device.get("deviceId") or device.get("id"):
                self.cameras.append({**device, "devId": dev_id})
        if not self.cameras:
            self.forget()
            raise SignInError("The account has no devices.")
        if len(self.cameras) == 1:
            return await self.choose(self.cameras[0]["devId"])
        return {"step": "camera", "cameras": [
            {"id": c["devId"], "name": c.get("name") or c.get("deviceName") or c["devId"]} for c in self.cameras
        ]}

    async def choose(self, device_id: str) -> dict:
        self._check_pending()
        camera = next((c for c in self.cameras if c["devId"] == device_id), None)
        if camera is None:
            raise SignInError("Unknown camera.")
        local_key = camera.get("localKey") or (await self.api.get_device(device_id)).get("localKey")
        if not local_key:
            raise SignInError("The cloud gave no local key for this device.")
        password = (await self.api.get_rtc_config(device_id)).get("password") or ""
        host = await asyncio.to_thread(find_host, device_id)
        previous = load(self.path)
        if not host and previous.get("device_id") == device_id:
            host = previous.get("camera_host", "")
        same_camera = previous.get("device_id") == device_id
        # A failed fetch must not take away the list the camera already has.
        lullabies = await self._lullabies(device_id) or (previous.get("lullabies", []) if same_camera else [])
        save(self.path, {
            "device_id": device_id, "local_key": local_key, "p2p_password": password, "uid": self.uid,
            "camera_host": host, "phone_device_id": self.api.device_id, "lullabies": lullabies,
        })
        same = previous.get("p2p_password") == password if previous.get("p2p_password") else None
        log.info(
            "Signed in: camera saved (address %s, video password %s)", "found" if host else "not found",
            "missing" if not password else {None: "received", True: "unchanged", False: "changed"}[same],
        )
        self.forget()
        return {"step": "done", "found": bool(host), "video": bool(password)}

    async def _lullabies(self, device_id: str) -> list[dict]:
        """The camera's lullaby catalogue; empty when the cloud does not give it, which does not fail the sign-in."""
        try:
            result = await self.api.get_audio_catalogue(device_id, LULLABY_BIZ_CODE)
        except (TuyaAPIError, aiohttp.ClientError, asyncio.TimeoutError, ValueError) as error:
            log.warning("No lullaby list: %s", getattr(error, "code", type(error).__name__))
            return []
        entries = result.get("audioInfoVOList") if isinstance(result, dict) else None
        tracks = [
            {"id": entry["id"], "name": str(entry.get("name") or entry["id"])}
            for entry in entries or [] if isinstance(entry, dict) and isinstance(entry.get("id"), int)
        ]
        log.info("Lullaby list: %d entries", len(tracks))
        return tracks


def application(options: dict, signin: SignIn, on_saved) -> web.Application:
    page = Path(__file__).with_name("signin.html")

    @web.middleware
    async def ingress_only(request, handler):
        if request.remote != INGRESS_PROXY:
            raise web.HTTPForbidden()
        return await handler(request)

    async def index(request):
        return web.FileResponse(page)

    async def status(request):
        settings = apply(options, load(signin.path))
        return web.json_response({
            "source": "account" if load(signin.path).get("local_key") else "options" if options.get("local_key") else None,
            "host": bool(settings.get("camera_host")),
        })

    async def step(request):
        # JSON only: another site's form cannot send it.
        if request.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType()
        body = await request.json()
        try:
            name = request.match_info["step"]
            if name == "login":
                answer = await signin.start(body.get("email", ""), body.get("password", ""), body.get("country", ""))
            elif name == "code":
                answer = await signin.code(body.get("code", ""))
            else:
                answer = await signin.choose(body.get("id", ""))
        except SignInError as error:
            return web.json_response({"error": str(error)}, status=400)
        except TuyaAPIError as error:
            log.warning("The cloud refused the sign-in: %s", error.code)
            return web.json_response({"error": f"The cloud refused: {error.code} {error.message}"}, status=400)
        except (aiohttp.ClientError, asyncio.TimeoutError) as error:
            log.warning("The cloud is unreachable: %s", type(error).__name__)
            return web.json_response({"error": "The cloud is unreachable."}, status=502)
        if answer["step"] == "done":
            on_saved()
        return web.json_response(answer)

    app = web.Application(middlewares=[ingress_only], client_max_size=4096)
    app.add_routes([
        web.get("/", index), web.get("/api/status", status), web.post("/api/{step:login|code|camera}", step),
    ])
    return app


def ingress_port() -> int:
    request = urllib.request.Request(
        "http://supervisor/addons/self/info",
        headers={"Authorization": f"Bearer {os.environ['SUPERVISOR_TOKEN']}"},
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)["data"]["ingress_port"]


def serve_page(options: dict, path: Path, on_saved) -> None:
    """Run the sign-in page on a thread of its own."""

    async def run() -> None:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as http:
            # The pause lets the answer reach the page before the restart.
            app = application(options, SignIn(path, http), lambda: asyncio.get_running_loop().call_later(2, on_saved))
            runner = web.AppRunner(app, access_log=None)
            await runner.setup()
            await web.TCPSite(runner, "0.0.0.0", ingress_port()).start()
            await asyncio.Event().wait()

    def target() -> None:
        try:
            asyncio.run(run())
        except (OSError, KeyError, ValueError):
            log.exception("The sign-in page did not start")

    threading.Thread(target=target, name="signin", daemon=True).start()
