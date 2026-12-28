"""The monitor's data points as Home Assistant entities. Pure functions, no I/O.

DPS numbers and value formats follow https://github.com/thekoma/aventproxy (MIT).
"""
from __future__ import annotations

import base64
import binascii
import json
import time
from dataclasses import dataclass, field
from typing import Any, Callable

SENSITIVITY = {"low": "0", "medium": "1", "high": "2"}
PLAY_MODES = {"Loop all": "loop", "Repeat one": "loop1", "Shuffle": "shuffle"}
TIMERS = {"Off": 0, "5 min": 300, "10 min": 600, "20 min": 1200, "30 min": 1800, "60 min": 3600, "90 min": 5400}
LULLABY_COMMANDS = ("play", "pause", "stop", "next", "prev")
# The namespace of the camera's lullaby catalogue in the cloud.
LULLABY_BIZ_CODE = "phi-no-bm"
BREATHING_STATES = {"b": "breathing", "m": "moving", "o": "not detected"}
SENSEIQ_STALE_S = 60
ALARM_MAX_AGE_S = 180
SLEEP_STALE_S = 300
SLEEP_STAGES = {"a": "awake", "l": "light", "d": "deep", "o": "out of bed", "i": "settling"}


@dataclass(frozen=True)
class Entity:
    component: str
    key: str
    name: str
    dp: str | None
    config: dict[str, Any] = field(default_factory=dict)
    # data point value -> state payload; None means "do not publish".
    read: Callable[[dict], str | None] = lambda dps: None
    # command payload -> data points to write; None for a read-only entity.
    write: Callable[[str], dict | None] | None = None


def decode_json(raw: object) -> dict | None:
    """A data point carrying JSON: plain, base64, or base64 of hex."""
    if not isinstance(raw, str) or not raw.strip():
        return raw if isinstance(raw, dict) else None
    text = raw.strip()
    if not text.startswith("{"):
        try:
            text = base64.b64decode(text, validate=True).decode()
        except (binascii.Error, UnicodeDecodeError, ValueError):
            return None
    try:
        if not text.startswith("{"):
            text = bytes.fromhex(text).decode()
        data = json.loads(text)
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _bool(dp: str) -> Callable[[dict], str | None]:
    return lambda dps: None if dp not in dps else ("ON" if dps[dp] else "OFF")


def _plain(dp: str, scale: int = 1) -> Callable[[dict], str | None]:
    def read(dps: dict) -> str | None:
        value = dps.get(dp)
        if value is None:
            return None
        return f"{value / scale:g}" if scale != 1 else str(value)

    return read


def _choice(dp: str, options: dict[str, str]) -> Callable[[dict], str | None]:
    def read(dps: dict) -> str | None:
        return next((name for name, raw in options.items() if raw == str(dps.get(dp))), None)

    return read


def switch(key: str, name: str, dp: str, on: Any = True, off: Any = False, **config: Any) -> Entity:
    def read(dps: dict) -> str | None:
        return None if dp not in dps else ("ON" if dps[dp] == on else "OFF")

    return Entity("switch", key, name, dp, config, read, lambda p: {"ON": {dp: on}, "OFF": {dp: off}}.get(p))


def number(key: str, name: str, dp: str, low: float, high: float, step: float, scale: int = 1, **config: Any) -> Entity:
    def write(payload: str) -> dict | None:
        try:
            value = float(payload)
        except ValueError:
            return None
        return {dp: round(value * scale)} if low <= value <= high else None

    return Entity("number", key, name, dp, {"min": low, "max": high, "step": step, **config}, _plain(dp, scale), write)


def select(key: str, name: str, dp: str, options: dict[str, str], **config: Any) -> Entity:
    return Entity(
        "select", key, name, dp, {"options": list(options), **config}, _choice(dp, options),
        lambda p: {dp: options[p]} if p in options else None,
    )


def timer(key: str, name: str, dp_switch: str, dp_seconds: str, **config: Any) -> Entity:
    def read(dps: dict) -> str | None:
        if dp_switch not in dps:
            return None
        if not dps[dp_switch]:
            return "Off"
        return next((label for label, s in TIMERS.items() if s == dps.get(dp_seconds)), None)

    def write(payload: str) -> dict | None:
        if payload == "Off":
            return {dp_switch: False}
        return {dp_switch: True, dp_seconds: TIMERS[payload]} if payload in TIMERS else None

    return Entity("select", key, name, dp_seconds, {"options": list(TIMERS), **config}, read, write)


def button(command: str) -> Entity:
    return Entity(
        "button", f"lullaby_{command}", f"Lullaby {command}", "201", {},
        write=lambda p: {"201": command} if p == "PRESS" else None,
    )


def _senseiq(dps: dict) -> dict | None:
    data = decode_json(dps.get("3"))
    return data if data and "br" in data else None


def _breathing_rate(dps: dict) -> str | None:
    data = _senseiq(dps)
    if data is None:
        return None
    rate = data.get("br")
    return str(rate) if isinstance(rate, int) and rate > 0 else "None"


def _breathing_state(dps: dict) -> str | None:
    data = _senseiq(dps)
    return None if data is None else BREATHING_STATES.get(data.get("r"), str(data.get("r")))


def _presence(dps: dict) -> str | None:
    data = _senseiq(dps)
    return None if data is None or "r" not in data else ("OFF" if data["r"] == "o" else "ON")


def _sleep(dps: dict) -> dict | None:
    """DPS 4, while its session is running (start + duration is recent)."""
    data = decode_json(dps.get("4"))
    if not data or not isinstance(data.get("st"), int) or not isinstance(data.get("sd"), int):
        return None
    return data if time.time() - data["st"] - data["sd"] <= SLEEP_STALE_S else {}


def _sleep_stage(dps: dict) -> str | None:
    data = _sleep(dps)
    return None if data is None else SLEEP_STAGES.get(data.get("css"), "None")


def _sleep_minutes(dps: dict) -> str | None:
    data = _sleep(dps)
    return None if data is None else str(data["sd"] // 60) if data else "None"


def _lullaby_track(dps: dict) -> str | None:
    data = decode_json(dps.get("248"))
    return str(data["id"]) if data and "id" in data else None


def lullaby_select(tracks: list[dict]) -> Entity:
    """The picker over the camera's own catalogue ({"id", "name"}); choosing a lullaby starts it."""
    ids: dict[str, int] = {}
    for track in tracks:
        name = track["name"]
        ids[f"{name} ({track['id']})" if name in ids else name] = track["id"]
    names = {str(number_): name for name, number_ in ids.items()}

    def read(dps: dict) -> str | None:
        current = _lullaby_track(dps)
        return None if current is None else names.get(current, "None")

    def write(payload: str) -> dict | None:
        if payload not in ids:
            return None
        return {"202": json.dumps({"bizcode": LULLABY_BIZ_CODE, "id": ids[payload]}), "201": "play"}

    return Entity("select", "lullaby", "Lullaby", "248", {"options": list(ids), "icon": "mdi:music-note"}, read, write)


def _text(dp: str) -> Callable[[dict], str | None]:
    return lambda dps: None if dps.get(dp) in (None, "") else str(dps[dp])[:250]


_DIAG = {"entity_category": "diagnostic"}
_CONF = {"entity_category": "config"}
_C = {"device_class": "temperature", "unit_of_measurement": "°C"}
# Entities that go unknown when the once-a-second SenseIQ report stops.
SENSEIQ_KEYS = ("breathing_rate", "breathing_state", "presence")

ENTITIES: tuple[Entity, ...] = (
    Entity("sensor", "temperature", "Temperature", "207", {**_C, "state_class": "measurement"}, _plain("207", 100)),
    Entity("sensor", "breathing_rate", "Breathing rate", "3",
           {"unit_of_measurement": "br/min", "state_class": "measurement", "icon": "mdi:lungs"}, _breathing_rate),
    Entity("sensor", "breathing_state", "SenseIQ state", "3", {"icon": "mdi:baby-face-outline"}, _breathing_state),
    Entity("binary_sensor", "presence", "Baby detected", "3", {"device_class": "occupancy"}, _presence),
    Entity("binary_sensor", "senseiq_no_signal", "SenseIQ no signal", "15", _DIAG, _bool("15")),
    Entity("sensor", "sleep_stage", "Sleep stage", "4", {"icon": "mdi:sleep"}, _sleep_stage),
    Entity("sensor", "sleep_duration", "Sleep session duration", "4",
           {"device_class": "duration", "unit_of_measurement": "min"}, _sleep_minutes),
    Entity("binary_sensor", "motion", "Motion", None, {"device_class": "motion"}),
    Entity("binary_sensor", "sound", "Sound or cry", None, {"device_class": "sound"}),
    # Handled by the bridge, not by the monitor: draws both alert frames on the video for a moment.
    Entity("button", "test_frame", "Test alert frame", None, {"icon": "mdi:crop-free"}, write=lambda payload: {}),
    Entity("sensor", "last_alert", "Last alert", None, {"icon": "mdi:bell-outline"}),
    Entity("sensor", "lullaby_state", "Lullaby state", "246", {"icon": "mdi:music"}, _text("246")),
    Entity("sensor", "lullaby_track", "Lullaby track id", "248", _DIAG, _lullaby_track),
    Entity("sensor", "device_errors", "Device errors", "18", _DIAG, _plain("18")),
    switch("night_light", "Night light", "138", icon="mdi:lightbulb-night"),
    number("night_light_brightness", "Night light brightness", "158", 1, 100, 1, unit_of_measurement="%"),
    timer("night_light_timer", "Night light timer", "241", "240"),
    number("lullaby_volume", "Lullaby volume", "209", 1, 100, 1, unit_of_measurement="%"),
    select("lullaby_mode", "Lullaby mode", "203", PLAY_MODES),
    timer("lullaby_timer", "Lullaby timer", "243", "244"),
    *(button(command) for command in LULLABY_COMMANDS),
    switch("privacy", "Privacy mode", "237", on="1", off="0", icon="mdi:eye-off"),
    switch("senseiq", "SenseIQ", "1", **_CONF),
    switch("awake_alert", "Awake alert", "11", **_CONF),
    number("awake_alert_delay", "Awake alert delay", "8", 0, 600, 30, unit_of_measurement="s", **_CONF),
    switch("cry_alert", "Cry alert", "12", **_CONF),
    switch("motion_detection", "Motion alert", "134", **_CONF),
    select("motion_sensitivity", "Motion sensitivity", "106", SENSITIVITY, **_CONF),
    switch("sound_detection", "Sound alert", "139", **_CONF),
    select("sound_sensitivity", "Sound sensitivity", "140", SENSITIVITY, **_CONF),
    switch("temperature_alert", "Temperature alert", "231", **_CONF),
    number("temperature_high", "Temperature upper limit", "233", 0, 40, 1, 100, unit_of_measurement="°C", **_CONF),
    number("temperature_low", "Temperature lower limit", "234", 0, 40, 1, 100, unit_of_measurement="°C", **_CONF),
)


def alerts(dps: dict, pushed: bool, now: float) -> list[tuple[str | None, str]]:
    """The alerts in one message: (binary sensor key or None, alert name).

    DPS 212 keeps the last alarm and carries its time, so it is judged by age. 250 and 141 carry
    no time: they count only when pushed, never from the answer to a state query.
    """
    found: list[tuple[str | None, str]] = []
    record = decode_json(dps.get("212"))
    if record and record.get("alarm", True):
        stamp, command = record.get("time"), str(record.get("cmd", ""))
        if isinstance(stamp, int) and command and now - stamp <= ALARM_MAX_AGE_S:
            key = {"ipc_motion": "motion", "ipc_human": "motion", "ipc_bang": "sound", "ipc_cry": "sound"}.get(command)
            found.append((key, command))
    if pushed:
        if dps.get("250") == "motion_detection":
            found.append(("motion", "motion_detection"))
        if dps.get("141"):
            found.append(("sound", "decibel_upload"))
    return found


def discovery(entity: Entity, base: str) -> tuple[str, dict]:
    """The MQTT discovery topic and payload of one entity."""
    unique = f"{base}_{entity.key}"
    payload: dict[str, Any] = {
        "name": entity.name,
        "unique_id": unique,
        "availability_topic": f"{base}/availability",
        "device": {"identifiers": [base], "name": "Baby monitor", "manufacturer": "Philips Avent"},
        **entity.config,
    }
    if entity.component != "button":
        payload["state_topic"] = f"{base}/{entity.key}/state"
    if entity.write is not None:
        payload["command_topic"] = f"{base}/{entity.key}/set"
    return f"homeassistant/{entity.component}/{base}/{entity.key}/config", payload
