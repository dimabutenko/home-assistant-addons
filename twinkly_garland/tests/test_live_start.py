"""Overlapping starts and stops: never two streams on one garland. Fake garland, no device. Run: python tests/test_live_start.py"""
import sys
import threading
import time

from harness import *  # noqa
from app import device, formula, live, main

HOST = "fake-host"
DEV = {"name": "Balcony", "host": HOST}
LAYOUT = layouts()["wall"]


class FakeGarland:
    def __init__(self):
        self.mode = "off"

    def get_mode(self):
        return {"mode": self.mode}

    def set_mode(self, mode):
        self.mode = mode

    def set_rt_frame_socket(self, data, version):
        pass


def slow_layout(dev, mapping="plane"):
    """Stands for the slow part of a start (layout, history of Home Assistant). The effect "Slow" takes longer."""
    time.sleep(0.3)
    return LAYOUT


streams = []
_init = live.LiveStream.__init__


def recording_init(self, *a, **k):
    _init(self, *a, **k)
    streams.append(self)


def slow_connect(host):
    """A real garland takes a moment to answer: the window between "stop the old stream" and "register the new one"."""
    time.sleep(0.15)
    return garland


garland = FakeGarland()
live.LiveStream.__init__ = recording_init
device.connect = slow_connect
device.render_layout = slow_layout
main.find_device = lambda name: DEV
formula.get = lambda name: {"name": name, "code": "gray(u)", "params": [], "inputs": []}


def alive():
    return [s for s in streams if s.thread.is_alive()]


def together(*calls, gap: float = 0.05):
    """Run the calls in threads, each a moment after the previous one (so their order is known)."""
    threads = [threading.Thread(target=c) for c in calls]
    for t in threads:
        t.start()
        time.sleep(gap)
    for t in threads:
        t.join(timeout=30)


def reset():
    for s in alive():
        s.stop(restore=False)
    streams.clear()
    device.live_hosts.clear()
    garland.mode = "off"


bad = []


def check(cond, what):
    if not cond:
        bad.append(what)


def one_stream(case: str, name: str):
    on = [s.name for s in alive()]
    check(on == [name], f"{case}: streaming {on}, expected only {name!r}")
    check(device.live_hosts.get(HOST) in alive(), f"{case}: the running stream is not the registered one")
    check(garland.mode == "rt", f"{case}: mode {garland.mode}")


def start(name: str):
    return lambda: main.start_live(name, ["Balcony"])


def stop():
    main.api_live_stop(main.LiveStop(devices=["Balcony"]))


# two effects started at about the same time: the later one plays, alone
together(start("A"), start("B"))
one_stream("two starts", "B")
stop()
check(not alive(), f"two starts: Stop left {[s.name for s in alive()]}")
check(garland.mode == "off", f"two starts: mode after Stop is {garland.mode}, expected the mode from before")
reset()

# the same, while something is already playing (the reported case)
main.start_live("Old", ["Balcony"])
together(start("A"), start("B"))
one_stream("replacing a stream", "B")
stop()
check(not alive() and garland.mode == "off", f"replacing a stream: after Stop {[s.name for s in alive()]}, mode {garland.mode}")
reset()

# a double click
together(start("A"), start("A"))
one_stream("double click", "A")
reset()

# Stop pressed while an effect is still being prepared: it must not start afterwards
together(start("A"), stop)
check(not alive(), f"stop during a start: streaming {[s.name for s in alive()]}")
check(garland.mode == "off", f"stop during a start: mode {garland.mode}")
reset()

# whatever starts a stream, the one that was registered for the garland is stopped
for name in ("A", "B"):
    live.LiveStream(DEV, live.LiveScene(formula.get(name), LAYOUT), name).start()
one_stream("start over a running stream", "B")
stop()
check(garland.mode == "off", f"start over a running stream: mode after Stop is {garland.mode}")
reset()

print("\n".join(bad) or "ALL OK")
sys.exit(1 if bad else 0)
