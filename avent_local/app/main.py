"""Bridge between the monitor's LAN data points and MQTT; also runs the RTSP server.

Nothing here talks to the internet (signin.py does, when the user signs in). Secrets are never logged.
"""
from __future__ import annotations

import json
import logging
import os
import queue
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

import paho.mqtt.client as mqtt
import tinytuya

import signin
from entities import ENTITIES, SENSEIQ_KEYS, SENSEIQ_STALE_S, alerts, discovery, lullaby_select

log = logging.getLogger("avent_local")

BASE = "avent_local"
EVENT_HOLD_S = 30
HEARTBEAT_S = 9
RECONNECT_S = 15
# The monitor is silent while it has nothing to report (no child in bed), so silence is followed by a question.
QUIET_S = 60
RTSP_RESTART_S = 10
TEST_FRAME_S = 20


def mqtt_settings(options: dict) -> dict:
    """The broker from the options, else from the Supervisor's MQTT service."""
    if options.get("mqtt_host"):
        return {
            "host": options["mqtt_host"], "port": options.get("mqtt_port") or 1883,
            "username": options.get("mqtt_user") or "", "password": options.get("mqtt_password") or "",
        }
    request = urllib.request.Request(
        "http://supervisor/services/mqtt",
        headers={"Authorization": f"Bearer {os.environ['SUPERVISOR_TOKEN']}"},
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)["data"]


class Rtsp:
    """The video server, a child process that gets its secrets on stdin."""

    def __init__(self, options: dict):
        self.config = None
        if options.get("p2p_password"):
            self.config = {
                "DeviceID": options["device_id"], "LocalKey": options["local_key"],
                "Password": options["p2p_password"], "UID": options.get("uid", ""), "IP": options["camera_host"],
                "Address": options.get("rtsp_address") or "127.0.0.1", "Port": options.get("rtsp_port") or 38556,
                "RTSPPassword": options.get("rtsp_password") or "",
            }
        else:
            log.warning("No p2p_password: video is off")
        self.process: subprocess.Popen | None = None
        self.started = 0.0
        self.shown: tuple[bool, bool] = (False, False)
        self.stopped = False

    def stop(self) -> None:
        """End the video server for good."""
        self.stopped = True
        if self.process and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(5)
            except subprocess.TimeoutExpired:
                self.process.kill()

    def show(self, motion: bool, sound: bool) -> None:
        """Tell the video server which alert frames to draw."""
        if (motion, sound) == self.shown or not self.process or self.process.poll() is not None:
            return
        self.shown = (motion, sound)
        self._send({"motion": motion, "sound": sound})

    def _send(self, message: dict) -> None:
        try:
            self.process.stdin.write((json.dumps(message) + "\n").encode())
            self.process.stdin.flush()
        except OSError:
            log.warning("The video server does not take messages")

    def keep_running(self) -> None:
        if self.stopped or self.config is None or (self.process and self.process.poll() is None):
            return
        if time.monotonic() - self.started < RTSP_RESTART_S:
            return
        self.started = time.monotonic()
        self.process = subprocess.Popen([os.environ.get("AVENT_RTSP", "/usr/local/bin/avent-rtsp")], stdin=subprocess.PIPE)
        self.shown = (False, False)
        self._send(self.config)


class Bridge:
    def __init__(self, client: mqtt.Client, lullabies: list[dict] | None = None):
        self.client = client
        self.entities = (*ENTITIES, lullaby_select(lullabies)) if lullabies else ENTITIES
        self.dps: dict = {}
        self.published: dict[str, str] = {}
        self.commands: queue.Queue = queue.Queue()
        self.writers = {e.key: e.write for e in self.entities if e.write}
        self.event_off: dict[str, float] = {}
        self.senseiq_seen = 0.0
        self.online = False
        self.test_until = 0.0

    # Called on the MQTT thread.
    def on_connect(self, client, userdata, flags, reason, properties=None) -> None:
        if reason != 0:
            log.error("MQTT refused the connection: %s", reason)
            return
        for entity in self.entities:
            topic, payload = discovery(entity, BASE)
            client.publish(topic, json.dumps(payload), retain=True)
        client.subscribe(f"{BASE}/+/set")
        self.published.clear()
        self.publish("availability", "online" if self.online else "offline")

    def on_message(self, client, userdata, message) -> None:
        # A retained command would replay an old action on every start.
        if message.retain:
            return
        self.commands.put((message.topic.split("/")[1], message.payload.decode(errors="replace")))

    def publish(self, key: str, value: str) -> None:
        topic = f"{BASE}/{key}" if key == "availability" else f"{BASE}/{key}/state"
        if self.published.get(topic) != value:
            self.published[topic] = value
            self.client.publish(topic, value, retain=True)

    def set_online(self, online: bool) -> None:
        if online != self.online:
            log.info("Camera %s", "connected" if online else "unreachable")
        if online:
            for key in ("motion", "sound"):
                if key not in self.event_off:
                    self.publish(key, "OFF")
        self.online = online
        self.publish("availability", "online" if online else "offline")

    def take(self, dps: dict, pushed: bool) -> None:
        """One message from the camera."""
        self.dps.update(dps)
        if "3" in dps:
            self.senseiq_seen = time.monotonic()
        for entity in self.entities:
            if entity.dp in dps or (entity.component == "select" and entity.dp is not None):
                value = entity.read(self.dps)
                if value is not None:
                    self.publish(entity.key, value)
        for key, name in alerts(dps, pushed, time.time()):
            self.publish("last_alert", name)
            if key:
                self.publish(key, "ON")
                self.event_off[key] = time.monotonic() + EVENT_HOLD_S

    def ask(self, device) -> bool:
        """Query a quiet monitor; False when it does not answer."""
        device.set_socketTimeout(5)
        answer = device.status() or {}
        device.set_socketTimeout(1)
        dps = answer.get("dps")
        if not dps:
            return False
        # The answer repeats the last SenseIQ reading, however old: it must not look current.
        self.take({key: value for key, value in dps.items() if key != "3"}, pushed=False)
        return True

    def tick(self) -> None:
        now = time.monotonic()
        # A sleep session ends by going silent, so it is judged again as time passes.
        for entity in self.entities:
            if entity.dp == "4" and (value := entity.read(self.dps)) is not None:
                self.publish(entity.key, value)
        for key, deadline in list(self.event_off.items()):
            if now >= deadline:
                self.publish(key, "OFF")
                del self.event_off[key]
        if self.senseiq_seen and now - self.senseiq_seen > SENSEIQ_STALE_S:
            self.senseiq_seen = 0.0
            for key in SENSEIQ_KEYS:
                self.publish(key, "None")

    def frame(self) -> tuple[bool, bool]:
        """Which alert frames the video should carry now: (motion, sound)."""
        if time.monotonic() < self.test_until:
            return True, True
        return "motion" in self.event_off, "sound" in self.event_off

    def next_write(self) -> dict | None:
        try:
            key, payload = self.commands.get_nowait()
        except queue.Empty:
            return None
        if key == "test_frame":
            self.test_until = time.monotonic() + TEST_FRAME_S
            return None
        write = self.writers.get(key)
        points = write(payload) if write else None
        if points is None:
            log.warning("Ignored command for %s", key)
        return points


def serve(options: dict, bridge: Bridge, rtsp: Rtsp) -> None:
    """Keep one LAN data connection open and move messages both ways."""
    while True:
        device = tinytuya.Device(
            options["device_id"], options["camera_host"], options["local_key"], version=3.5, persist=True
        )
        device.set_socketTimeout(5)
        answer = device.status() or {}
        if answer.get("dps"):
            device.set_socketTimeout(1)
            bridge.set_online(True)
            bridge.take(answer["dps"], pushed=False)
            session(device, bridge, rtsp)
        else:
            log.debug("Camera read failed: %s", answer.get("Err"))
        bridge.set_online(False)
        device.close()
        rtsp.keep_running()
        time.sleep(RECONNECT_S)


def session(device, bridge: Bridge, rtsp: Rtsp) -> None:
    heartbeat = time.monotonic()
    heard = time.monotonic()
    while True:
        points = bridge.next_write()
        if points:
            log.info("Writing data point(s) %s", ", ".join(points))
            device.set_multiple_values(points, nowait=True)
        message = device.receive()
        if message:
            if message.get("Error"):
                log.warning("Camera connection lost: %s", message.get("Err"))
                return
            dps = message.get("dps") or (message.get("data") or {}).get("dps")
            if dps:
                heard = time.monotonic()
                bridge.take(dps, pushed=True)
        if time.monotonic() - heartbeat > HEARTBEAT_S:
            device.heartbeat(nowait=True)
            heartbeat = time.monotonic()
        if time.monotonic() - heard > QUIET_S:
            if not bridge.ask(device):
                log.warning("The camera does not answer, reconnecting")
                return
            heard = time.monotonic()
        bridge.tick()
        rtsp.keep_running()
        rtsp.show(*bridge.frame())


def main() -> None:
    options_path = Path(os.environ.get("AVENT_OPTIONS", "/data/options.json"))
    with open(options_path, encoding="utf-8") as handle:
        options = json.load(handle)
    logging.basicConfig(level=(options.get("log_level") or "info").upper(), format="%(asctime)s %(levelname)s %(message)s")
    account = options_path.with_name("account.json")
    rtsp: Rtsp | None = None

    def restart() -> None:
        """Start over with the new sign-in."""
        log.info("Restarting with the new sign-in")
        if rtsp:
            rtsp.stop()
        os.execv(sys.executable, [sys.executable, "-u", os.path.abspath(__file__)])

    if os.environ.get("SUPERVISOR_TOKEN"):
        signin.serve_page(options, account, restart)

    settings = signin.apply(options, signin.load(account))
    if settings.get("device_id") and not options.get("camera_host"):
        settings = {**settings, "camera_host": signin.find_host(settings["device_id"]) or settings.get("camera_host", "")}
    missing = [key for key in ("camera_host", "device_id", "local_key") if not settings.get(key)]
    if missing:
        log.warning("Not set up (%s): open the add-on's web page and sign in", ", ".join(missing))
        threading.Event().wait()

    broker = mqtt_settings(options)
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=BASE)
    if broker.get("username"):
        client.username_pw_set(broker["username"], broker.get("password"))
    bridge = Bridge(client, signin.load(account).get("lullabies"))
    client.on_connect = bridge.on_connect
    client.on_message = bridge.on_message
    client.will_set(f"{BASE}/availability", "offline", retain=True)
    client.connect_async(broker["host"], int(broker["port"]))
    client.loop_start()

    rtsp = Rtsp(settings)
    rtsp.keep_running()
    serve(settings, bridge, rtsp)


if __name__ == "__main__":
    main()
