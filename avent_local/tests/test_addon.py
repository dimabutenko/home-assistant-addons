"""Offline tests: no camera, no broker. Needs paho-mqtt and tinytuya installed."""
import base64
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "app"))

import entities
import main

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
