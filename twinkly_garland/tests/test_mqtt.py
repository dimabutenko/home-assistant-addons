"""Commands of the MQTT light, with a fake garland (no broker, no device)."""
import atexit
import os
import shutil
import sys
import tempfile
import threading

os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="twinkly_test_"))
atexit.register(shutil.rmtree, os.environ["DATA_DIR"], ignore_errors=True)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import device, mqtt_bridge  # noqa: E402

DEV = {"name": "Wall", "host": "192.0.2.1"}


class Garland:
    def __init__(self, mode: str):
        self.mode, self.brightness = mode, 100

    def get_mode(self):
        return {"mode": self.mode}

    def set_mode(self, mode):
        self.mode = mode

    def set_brightness(self, pct):
        self.brightness = pct


class Ctl:
    def __init__(self, fail: bool = False):
        self.fail, self.played = fail, []

    def play(self, effect, names):
        if self.fail:
            raise RuntimeError("no live scene is saved yet")
        self.played.append((effect, names))


def run(mode: str, cmd: dict, fail: bool = False):
    garland, ctl = Garland(mode), Ctl(fail)
    lock = threading.Lock()  # not reentrant: play() must not be called with the lock held
    device.connect = lambda host: garland
    device.retry = lambda fn, *a: fn(*a)
    device.lock_for = lambda host: lock
    mqtt_bridge.Bridge(ctl, {}).apply(DEV, cmd)
    return garland, ctl


g, c = run("off", {"state": "ON"})
assert c.played == [("random", ["Wall"])], c.played

g, c = run("off", {"state": "ON", "brightness": 128})
assert c.played == [("random", ["Wall"])] and g.brightness == 50

g, c = run("movie", {"state": "ON", "brightness": 255})  # the brightness slider of a garland that is on
assert c.played == [] and g.mode == "movie"

g, c = run("off", {"state": "ON", "effect": "live:Flame"})
assert c.played == [("live:Flame", ["Wall"])]

g, c = run("off", {"state": "ON"}, fail=True)
assert c.played == [] and g.mode == "off"  # no live effect: it stays off

g, c = run("movie", {"state": "OFF"})
assert c.played == [] and g.mode == "off"

print("mqtt: OK")
