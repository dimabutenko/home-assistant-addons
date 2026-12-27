"""The log of a slow start and of a slow ping (app/timing.py). Fake garland, no device. Run: python tests/test_timing.py"""
import logging
import sys
import threading
import time

from harness import *  # noqa
from app import device, layered, main, timing

HOST = "fake-host"
DEV = {"name": "Balcony", "host": HOST}
LAYOUT = layouts()["wall"]


class FakeGarland:
    mode = "off"
    slow = 0.0  # seconds one get_mode takes

    def get_mode(self):
        time.sleep(self.slow)
        return {"mode": self.mode}

    def set_mode(self, mode):
        self.mode = mode

    def set_rt_frame_socket(self, data, version):
        pass


class Records(logging.Handler):
    def __init__(self):
        super().__init__()
        self.lines = []

    def emit(self, record):
        self.lines.append(record.getMessage())


garland, records = FakeGarland(), Records()
for name in ("twinkly.timing", "twinkly.live"):
    logging.getLogger(name).addHandler(records)
device.connect = lambda host: garland
device.render_layout = lambda dev, mapping="plane": LAYOUT
main.find_device = lambda name: DEV
layered.get = lambda name: layered.default_item("wave", name)
timing.SLOW_S, timing.DUMP_S = 0.3, 0.6

bad = []


def check(cond, what):
    if not cond:
        bad.append(what)


def found(start: str) -> list:
    return [x for x in records.lines if x.startswith(start)]


def held_lock(seconds: float):
    """Somebody else keeps the device busy, as a call that hangs would."""
    def hold():
        with device.lock_for(HOST):
            time.sleep(seconds)
    t = threading.Thread(target=hold, name="holder")
    t.start()
    time.sleep(0.05)
    return t


main.start_live("A", ["Balcony"])
check(not found("slow start") and not found("start still"), f"a quick start was logged: {records.lines}")

t = held_lock(1.0)
out = main.start_live("B", ["Balcony"])
t.join()
check(out[0].get("live") == "B", f"the slow start did not play: {out}")
slow, dump = found("slow start"), found("start still")
check(len(slow) == 1 and "Balcony: device lock 0." in slow[0], f"the wait for the lock is not named: {slow}")
check(len(dump) == 1 and "in step Balcony: device lock" in dump[0], f"no dump naming the step: {dump[:1]}")
check(bool(dump) and "--- thread holder" in dump[0] and "--- thread ping Balcony" in dump[0], "the dump does not name the threads")

records.lines.clear()
garland.slow = 0.5
time.sleep(1.2)
check(any("slow ping of B" in x for x in records.lines), f"a slow ping was not logged: {records.lines}")
garland.slow = 0.0
main.api_live_stop(main.LiveStop(devices=["Balcony"]))

# `random` calls start_live: one watch, one line
records.lines.clear()
layered.load = lambda: [layered.default_item("wave", "C")]
t = held_lock(0.45)
main.start_live("random", ["Balcony"])
t.join()
check(len(found("slow start: random round")) + len(found("slow start: effect start")) == 1, f"nested watches: {found('slow start')}")
main.api_live_stop(main.LiveStop(devices=["Balcony"]))

print("\n".join(bad) or "ALL OK")
sys.exit(1 if bad else 0)
