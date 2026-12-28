"""Offline tests: no camera, no broker. Needs paho-mqtt, tinytuya, aiohttp and cryptography installed."""
import asyncio
import base64
import json
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app"))

import entities
import main
import signin

BY_KEY = {e.key: e for e in entities.ENTITIES}


class Client:
    def __init__(self):
        self.sent = []

    def publish(self, topic, payload, retain=False):
        self.sent.append((topic, payload, retain))

    def subscribe(self, topic):
        pass


def test_keys_are_unique():
    assert len(BY_KEY) == len(entities.ENTITIES)


def test_reads():
    dps = {"207": 2410, "3": '{"r":"b","br":32}', "237": "0", "106": "1", "243": False, "244": 600, "233": 2200}
    assert BY_KEY["temperature"].read(dps) == "24.1"
    assert BY_KEY["breathing_rate"].read(dps) == "32"
    assert BY_KEY["breathing_state"].read(dps) == "breathing"
    assert BY_KEY["presence"].read(dps) == "ON"
    assert BY_KEY["presence"].read({"3": '{"r":"o","br":0}'}) == "OFF"
    assert BY_KEY["breathing_rate"].read({"3": '{"r":"o","br":0}'}) == "None"
    assert BY_KEY["privacy"].read(dps) == "OFF"
    assert BY_KEY["motion_sensitivity"].read(dps) == "medium"
    assert BY_KEY["lullaby_timer"].read(dps) == "Off"
    assert BY_KEY["temperature_high"].read(dps) == "22"
    assert BY_KEY["temperature"].read({}) is None


def test_sleep_session():
    session = {"st": int(time.time()) - 600, "sd": 600, "css": "d", "cssd": 60, "ssd": []}
    raw = base64.b64encode(json.dumps(session).encode().hex().encode()).decode()
    assert BY_KEY["sleep_stage"].read({"4": raw}) == "deep"
    assert BY_KEY["sleep_duration"].read({"4": raw}) == "10"
    session["st"] -= 3600
    assert BY_KEY["sleep_stage"].read({"4": json.dumps(session)}) == "None"
    assert BY_KEY["sleep_duration"].read({"4": json.dumps(session)}) == "None"


def test_writes():
    assert BY_KEY["night_light"].write("ON") == {"138": True}
    assert BY_KEY["privacy"].write("ON") == {"237": "1"}
    assert BY_KEY["temperature_high"].write("24") == {"233": 2400}
    assert BY_KEY["night_light_brightness"].write("101") is None
    assert BY_KEY["night_light_brightness"].write("x") is None
    assert BY_KEY["night_light_timer"].write("5 min") == {"241": True, "240": 300}
    assert BY_KEY["lullaby_play"].write("PRESS") == {"201": "play"}
    assert BY_KEY["sound_sensitivity"].write("loud") is None


def test_lullaby_select():
    tracks = [{"id": 7, "name": "Rain"}, {"id": 8, "name": "Rain"}]
    client = Client()
    bridge = main.Bridge(client, tracks)
    bridge.commands.put(("lullaby", "Rain (8)"))
    points = bridge.next_write()
    assert points["201"] == "play" and json.loads(points["202"]) == {"bizcode": "phi-no-bm", "id": 8}
    bridge.commands.put(("lullaby", "Snow"))
    assert bridge.next_write() is None
    bridge.take({"248": '{"bizcode":"phi-no-bm","id":7}'}, pushed=True)
    assert bridge.published["avent_local/lullaby/state"] == "Rain"
    bridge.take({"248": '{"id":99}'}, pushed=True)
    assert bridge.published["avent_local/lullaby/state"] == "None"
    bridge.on_connect(client, None, None, 0)
    config = next(json.loads(p) for t, p, _ in client.sent if t == "homeassistant/select/avent_local/lullaby/config")
    assert config["options"] == ["Rain", "Rain (8)"]
    assert all(e.key != "lullaby" for e in main.Bridge(Client()).entities)


def test_alerts():
    record = base64.b64encode(json.dumps({"cmd": "ipc_bang", "alarm": True, "time": 1000}).encode()).decode()
    assert entities.alerts({"212": record}, False, 1010.0) == [("sound", "ipc_bang")]
    assert entities.alerts({"212": record}, True, 2000.0) == []
    assert entities.alerts({"250": "motion_detection"}, False, 0) == []
    assert entities.alerts({"250": "motion_detection"}, True, 0) == [("motion", "motion_detection")]


def test_alert_frames():
    bridge = main.Bridge(Client())
    assert bridge.frame() == (False, False)
    bridge.take({"250": "motion_detection"}, pushed=True)
    assert bridge.frame() == (True, False)
    bridge.commands.put(("test_frame", "PRESS"))
    assert bridge.next_write() is None
    assert bridge.frame() == (True, True)


class Device:
    def __init__(self, answer):
        self.answer = answer

    def set_socketTimeout(self, seconds):
        pass

    def status(self):
        return self.answer


def test_asking_a_quiet_camera():
    client = Client()
    bridge = main.Bridge(client)
    dps = {"3": '{"r":"b","br":32}', "207": 2410, "250": "motion_detection", "141": "x"}
    assert bridge.ask(Device({"dps": dps}))
    assert bridge.published["avent_local/temperature/state"] == "24.1"
    # no false alerts and no old SenseIQ reading from a state query
    assert bridge.frame() == (False, False)
    assert "avent_local/breathing_rate/state" not in bridge.published
    assert not bridge.ask(Device({"Err": "901"}))
    assert not bridge.ask(Device(None))


def test_retained_commands_are_ignored():
    bridge = main.Bridge(Client())
    message = type("M", (), {"retain": True, "topic": "avent_local/night_light/set", "payload": b"ON"})()
    bridge.on_message(None, None, message)
    assert bridge.next_write() is None
    message.retain = False
    bridge.on_message(None, None, message)
    assert bridge.next_write() == {"138": True}


def test_bridge_publishes_once_and_expires_events():
    client = Client()
    bridge = main.Bridge(client)
    bridge.set_online(True)
    bridge.take({"207": 2410, "250": "motion_detection"}, pushed=True)
    count = len(client.sent)
    bridge.take({"207": 2410}, pushed=True)
    assert len(client.sent) == count
    bridge.event_off["motion"] = 0
    bridge.tick()
    assert client.sent[-1] == ("avent_local/motion/state", "OFF", True)


class Cloud:
    """A fake account with two devices; the code is 123456."""

    devices = [{"devId": "cam1", "name": "Nursery", "localKey": "key1"}, {"devId": "cam2", "name": "Other"}]

    def __init__(self, http, api_url, country_code, device_id):
        self.api_url, self.device_id, self.sid = api_url, device_id, ""

    async def get_rsa_token(self, email):
        return {"pbKey": PUBLIC_KEY, "token": "t"}

    async def login_password(self, email, encrypted, token, mfa_code=""):
        if not mfa_code:
            raise signin.TuyaAPIError("MFA_NEED_SEND_CODE", "")
        if mfa_code != "123456":
            raise signin.TuyaAPIError("MFA_CODE_ERROR", "")
        return {"sid": "s", "uid": "u1", "domain": {}}

    async def trigger_mfa(self, email, encrypted, token):
        pass

    async def discover_cameras(self):
        return self.devices

    async def get_device(self, dev_id):
        return {"localKey": "key2"}

    async def get_rtc_config(self, dev_id):
        return {"password": "p2p"}

    async def get_audio_catalogue(self, dev_id, code):
        assert code == "phi-no-bm"
        return {"audioInfoVOList": [{"id": 7, "name": "Rain"}, {"name": "no id"}]}


class NoCatalogue(Cloud):
    async def get_audio_catalogue(self, dev_id, code):
        raise signin.TuyaAPIError("PERMISSION_DENY", "")


def public_key():
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    pem = rsa.generate_private_key(65537, 2048).public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    return "".join(pem.decode().split("\n")[1:-2])


PUBLIC_KEY = public_key()


def test_sign_in():
    signin.find_host = lambda device_id: "10.0.0.5"

    async def run(path):
        flow = signin.SignIn(path, api_class=Cloud)
        assert await flow.start("a@b.c", "secret", "pl") == {"step": "code"}
        try:
            await flow.code("000000")
            raise AssertionError("a wrong code was accepted")
        except signin.TuyaAPIError:
            pass
        answer = await flow.code(" 123456 ")
        assert [c["id"] for c in answer["cameras"]] == ["cam1", "cam2"]
        assert flow.password == ""
        assert await flow.choose("cam2") == {"step": "done", "found": True, "video": True}
        try:
            await flow.choose("cam1")
            raise AssertionError("a finished sign-in was reused")
        except signin.SignInError:
            pass

    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "account.json"
        asyncio.run(run(path))
        saved = signin.load(path)
        text = path.read_text(encoding="utf-8")

        async def again(device_id):
            flow = signin.SignIn(path, api_class=NoCatalogue)
            await flow.start("a@b.c", "secret", "pl")
            await flow.code("123456")
            await flow.choose(device_id)
            return signin.load(path)["lullabies"]

        # a failed fetch keeps the list of the same camera and drops that of another one
        assert asyncio.run(again("cam2")) == [{"id": 7, "name": "Rain"}]
        assert asyncio.run(again("cam1")) == []
    assert saved["lullabies"] == [{"id": 7, "name": "Rain"}]
    assert saved["local_key"] == "key2" and saved["uid"] == "u1" and saved["camera_host"] == "10.0.0.5"
    assert "secret" not in text and "a@b.c" not in text


def test_sign_in_wins_over_options():
    options = {"camera_host": "", "local_key": "old", "device_id": "old", "log_level": "info"}
    assert signin.apply(options, {}) is options
    saved = {"device_id": "d", "local_key": "new", "camera_host": "10.0.0.5"}
    merged = signin.apply(options, saved)
    assert merged["local_key"] == "new" and merged["camera_host"] == "10.0.0.5" and merged["log_level"] == "info"
    assert signin.apply({**options, "camera_host": "10.0.0.9"}, saved)["camera_host"] == "10.0.0.9"


def test_page_refuses_everyone_but_ingress():
    from aiohttp.test_utils import TestClient, TestServer

    async def run(path):
        app = signin.application({}, signin.SignIn(path, api_class=Cloud), lambda: None)
        async with TestClient(TestServer(app)) as client:
            assert (await client.get("/")).status == 403
            signin.INGRESS_PROXY = "127.0.0.1"
            assert (await client.get("/")).status == 200
            assert await (await client.get("/api/status")).json() == {"source": None, "host": False}
            assert (await client.post("/api/login", data="email=a")).status == 415
            response = await client.post("/api/code", json={"code": "1"})
            assert response.status == 400 and "expired" in (await response.json())["error"]

    proxy = signin.INGRESS_PROXY
    with tempfile.TemporaryDirectory() as folder:
        try:
            asyncio.run(run(Path(folder) / "account.json"))
        finally:
            signin.INGRESS_PROXY = proxy


def test_manifest():
    import yaml

    config = yaml.safe_load((ROOT / "config.yaml").read_text(encoding="utf-8"))
    names = yaml.safe_load((ROOT / "translations" / "en.yaml").read_text(encoding="utf-8"))["configuration"]
    assert set(config["options"]) <= set(config["schema"])
    assert set(config["schema"]) == set(names)
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    assert f"## {config['version']}" in changelog


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("ok", name)
