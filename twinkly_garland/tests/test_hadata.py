"""The websocket reader of app/hadata.py against a fake connection, and the other caches that save requests."""
import json
import os
import queue
import time

import harness  # noqa: F401  (a temporary DATA_DIR)

os.environ["TWINKLY_HA_TOKEN"] = "test"
from app import hadata, layered, mqtt_bridge  # noqa: E402


class FakeHA:
    """One websocket connection; `states` is what Home Assistant has."""

    def __init__(self, states):
        self.states, self.out, self.sent = states, queue.Queue(), []
        self.out.put({"type": "auth_required"})

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def send(self, text):
        m = json.loads(text)
        self.sent.append(m)
        if m["type"] == "auth":
            self.out.put({"type": "auth_ok"})
        elif m["type"] == "subscribe_entities":
            self.sub = m["id"]
            self.out.put({"id": m["id"], "type": "result", "success": True})
            self.event({"a": {e: self.states[e] for e in m["entity_ids"] if e in self.states}})

    def event(self, ev):
        self.out.put({"id": self.sub, "type": "event", "event": ev})

    def recv(self, timeout=None):
        try:
            m = self.out.get(timeout=timeout)
        except queue.Empty:
            raise TimeoutError from None
        if m is None:
            raise ConnectionError
        return json.dumps(m)


def until(test, seconds=3.0):
    end = time.time() + seconds
    while not test():
        assert time.time() < end, "timed out"
        time.sleep(0.01)


def test_watcher():
    ha = FakeHA({"sensor.a": {"s": "5", "a": {"unit": "W", "old": 1}}, "sensor.b": {"s": "1", "a": {}}})
    w = hadata.Watcher(connect=lambda: ha)
    assert w.get("sensor.a") is None  # never waits
    w.prime(["sensor.a", "sensor.gone", "nonsense"])
    assert w.get("sensor.a") == {"state": "5", "attributes": {"unit": "W", "old": 1}}
    assert w.get("sensor.gone") is None and w.error("sensor.gone") == "entity not found"
    assert w.error("nonsense") == "entity not found"
    subs = [m for m in ha.sent if m["type"] == "subscribe_entities"]
    assert all("nonsense" not in m["entity_ids"] for m in subs)

    before = w.get("sensor.a")
    ha.event({"c": {"sensor.a": {"+": {"s": "7", "a": {"unit": "kW"}}, "-": {"a": ["old"]}}}})
    until(lambda: w.get("sensor.a")["state"] == "7")
    assert w.get("sensor.a")["attributes"] == {"unit": "kW"} and before["state"] == "5"

    w.prime(["sensor.b"])  # one more: the subscription is renewed, the old one dropped
    assert w.get("sensor.b")["state"] == "1"
    assert any(m["type"] == "unsubscribe_events" for m in ha.sent)

    ha.event({"r": ["sensor.b"]})
    until(lambda: w.get("sensor.b") is None)

    start = time.time()
    for _ in range(1000):  # a missing entity costs nothing
        w.get("sensor.gone")
    assert time.time() - start < 0.2


def test_no_connection():
    def refuse():
        raise ConnectionRefusedError
    w = hadata.Watcher(connect=refuse)
    start = time.time()
    w.prime(["sensor.a"])
    w.prime(["sensor.a"])
    assert time.time() - start < 1.0 and w.get("sensor.a") is None and "cannot reach" in w.error("sensor.a")


def test_clip_cache():
    made, broken = [], []
    real = layered.clip, hadata.snapshot_source, layered.CLIP_DISK_MAX

    def fake(item, layout, source=None):
        made.append(1)
        source({"entity": "sensor.x", "min": 0, "max": 1})
        return [bytes(3 * len(layout))] * 2

    def source():
        def read(inp):
            if broken:
                read.failed = True
            return None, None
        return read
    layered.clip, hadata.snapshot_source = fake, source
    try:
        layout = [{"x": 0.0, "y": 0.0}, {"x": 1.0, "y": 1.0}]
        item = {"name": "a", "brightness": 1.0, "colors": {"palettes": ["ocean"]}, "layers": []}
        frames, key = layered.clip_cached(item, layout)
        # another name, a whole number as the browser writes it: the same picture
        assert layered.clip_cached({**item, "name": "b", "brightness": 1, "origin": "user"}, layout) == (frames, key)
        layered._clips.clear()  # a restart of the add-on: the picture is on the disk
        assert layered.clip_cached(item, layout) == (frames, key) and len(made) == 1
        assert layered.clip_cached({**item, "brightness": 0.5}, layout)[1] != key
        assert layered.clip_cached(item, layout[:1])[1] != key and len(made) == 3
        broken.append(1)  # Home Assistant cannot be read: shown, not kept
        other = {**item, "brightness": 0.2}
        assert layered.clip_cached(other, layout)[1] is None and layered.clip_cached(other, layout)[1] is None and len(made) == 5
        broken.clear()
        layered.CLIP_DISK_MAX = 2
        layered.clip_cached({**item, "brightness": 0.3}, layout)
        assert len(list(layered._clips_dir().iterdir())) == 2
    finally:
        layered.clip, hadata.snapshot_source, layered.CLIP_DISK_MAX = real


def test_availability_published_once():
    sent = []
    b = mqtt_bridge.Bridge(None, {})
    b._pub = lambda topic, payload, retain=True: sent.append((topic, payload))
    for value in ("online", "online", "offline", "offline", "online"):
        b._pub_available("g", value)
    assert [p for _t, p in sent] == ["online", "offline", "online"]


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
