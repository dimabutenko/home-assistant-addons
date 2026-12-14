"""Try-on: the effect of the editor on the garlands, outside commands kept for the end. Fake garlands, no device.
Run: python tests/test_tryon.py"""
import sys
import time

from fastapi import HTTPException

from harness import *  # noqa
from app import device, layered, live, main, mqtt_bridge, scan, tryon

DEVS = [{"name": "Wall", "host": "wall-host"}, {"name": "Tree", "host": "tree-host"}]
LAYOUT = layouts()["wall"]


class FakeGarland:
    def __init__(self):
        self.mode, self.brightness, self.offline = "off", 100, False

    def get_mode(self):
        return {"mode": self.mode}

    def set_mode(self, mode):
        self.mode = mode

    def set_brightness(self, pct):
        self.brightness = pct

    def set_rt_frame_socket(self, data, version):
        pass


garlands = {d["host"]: FakeGarland() for d in DEVS}
wall, tree = garlands["wall-host"], garlands["tree-host"]


def connect(host):
    if garlands[host].offline:
        raise OSError("no answer")
    return garlands[host]


def saved(name: str) -> dict:
    return layered.default_item("wave", name)


SAVED = {"A": saved("A"), "B": saved("B")}
device.connect = connect
device.retry = lambda fn, *a: fn(*a)
device.render_layout = lambda dev, mapping="plane": LAYOUT
main.devices = lambda: DEVS
layered.get = SAVED.get
layered.load = lambda: list(SAVED.values())
ITEM = layered.default_item("wave", "Edited")

bad = []


def check(cond, what):
    if not cond:
        bad.append(what)


def stream(host="wall-host"):
    return device.live_hosts.get(host)


def shows(host="wall-host"):
    """What the garland does: the name of the live effect, or its mode."""
    st = stream(host)
    return st.name if st is not None and st.thread.is_alive() else garlands[host].mode


def wait(cond, seconds: float = 3.0) -> bool:
    end = time.time() + seconds
    while not cond() and time.time() < end:
        time.sleep(0.02)
    return cond()


def begin(*names, item=ITEM) -> str:
    return main.api_tryon_start(main.TryStart(item=item, devices=list(names)))["id"]


def end(sid: str):
    main.api_tryon_stop(sid)


def reset():
    tryon.stop()
    for st in list(device.live_hosts.values()):
        st.stop(restore=False)
    device.live_hosts.clear()
    for g in garlands.values():
        g.mode, g.brightness, g.offline = "off", 100, False


def mqtt(cmd: dict, host="wall-host"):
    dev = next(d for d in DEVS if d["host"] == host)
    mqtt_bridge.Bridge(main._BridgeGlue(), {}).apply(dev, cmd)


def play(effect: str, names=("Wall",)):
    return main.api_play(main.PlayReq(effect=effect, devices=list(names)))


def untouched(case: str, before):
    check(stream() is before and before.thread.is_alive(), f"{case}: the try-on stream was replaced or ended")
    check(wall.mode == "rt" and wall.brightness == 100, f"{case}: mode {wall.mode}, brightness {wall.brightness}")


# nothing from outside switches a held garland, and every caller gets a success answer
main.start_live("A", ["Wall"])
sid = begin("Wall")
held = stream()
check(shows() == "try-on" and held.hold, f"start: shows {shows()}")
status = main.api_status(fresh=True)
check(status[0]["tryon"] and status[0]["mode"] == "rt" and not status[1].get("tryon"), f"status: {status}")
for case, call in (
    ("MQTT off", lambda: mqtt({"state": "OFF"})),
    ("MQTT brightness", lambda: mqtt({"state": "ON", "brightness": 128})),
    ("MQTT effect", lambda: mqtt({"state": "ON", "effect": "live:B"})),
    ("api/play", lambda: check(play("live:B")[0]["held"], "api/play: not marked as held")),
    ("api/play random", lambda: play("random")),
    ("api/live/play", lambda: main.api_live_play(main.LivePlay(scene="B", devices=["Wall"], restart=True))),
    ("api/live/next", lambda: check(main.api_live_next(), "next: no answer")),
    ("api/live/stop", lambda: check(main.api_live_stop(main.LiveStop(devices=["Wall"]))["stopped"] == ["Wall"], "stop: not a success")),
):
    try:
        call()
    except HTTPException as exc:
        bad.append(f"{case}: {exc.status_code} {exc.detail}")
    untouched(case, held)

# the others work as usual, a random round leaves the held one alone
out = play("live:B", ("Wall", "Tree"))
check(shows("tree-host") == "B" and [o.get("held", False) for o in out] == [True, False], f"the other garland: {out}")
play("random", ("Wall", "Tree"))
untouched("random on both", held)
check(shows("tree-host") in ("A", "B"), f"random on both: the tree shows {shows('tree-host')}")

# another client changes the mode: real-time mode again
wall.mode = "movie"
check(wait(lambda: wall.mode == "rt"), f"mode from outside: {wall.mode}")
untouched("mode from outside", held)

# a scan is refused
try:
    main.api_scan_start(main.ScanStart(device="Wall"))
    bad.append("scan: started on a held garland")
    scan.stop()
except HTTPException as exc:
    check(exc.status_code == 409, f"scan: {exc.status_code}")
check("wall-host" not in device.scanning_hosts, "scan: the garland stayed marked as scanning")
reset()

# without a command from outside: the same live effect again, or the mode from before
main.start_live("A", ["Wall"])
tree.mode = "movie"
sid = begin("Wall", "Tree")
check(shows() == "try-on" and shows("tree-host") == "try-on", "two garlands: not both held")
end(sid)
check(shows() == "A" and stream().prev_mode == "off", f"restore an effect: {shows()}")
check(shows("tree-host") == "movie", f"restore a mode: {shows('tree-host')}")
main.api_live_stop(main.LiveStop(devices=["Wall"]))
check(shows() == "off", f"stop after the try-on: {shows()}")
reset()


# the last command from outside is carried out at the end
def after(start, commands, expected, case, brightness=100):
    if start:
        main.start_live(start, ["Wall"])
    sid = begin("Wall")
    for c in commands:
        c()
    end(sid)
    check(wait(lambda: shows() in expected, 1), f"{case}: shows {shows()}, expected {expected}")
    check(wall.brightness == brightness, f"{case}: brightness {wall.brightness}")
    reset()


stop = lambda: main.api_live_stop(main.LiveStop(devices=["Wall"]))  # noqa: E731
after(None, [lambda: play("live:B")], ("B",), "effect")
after("A", [lambda: play("live:B"), lambda: mqtt({"state": "OFF"})], ("off",), "off after an effect")
after("A", [lambda: mqtt({"state": "OFF"}), lambda: play("live:B")], ("B",), "effect after off")
after(None, [lambda: mqtt({"state": "ON", "effect": "live:B", "brightness": 128})], ("B",), "MQTT effect", 50)
after("A", [lambda: mqtt({"state": "ON", "brightness": 128})], ("A",), "brightness only", 50)
after(None, [lambda: mqtt({"state": "ON"})], ("A", "B"), "turn on, was off")
after(None, [lambda: play("random")], ("A", "B"), "random")
after("A", [lambda: main.api_live_next()], ("B",), "next")
after("A", [stop], ("off",), "stop")
after("A", [lambda: mqtt({"state": "OFF"}), stop], ("off",), "stop after off")
after(None, [lambda: main.api_live_next()], ("off",), "next while nothing played")

# an effect that is gone at the end: back to the mode from before
SAVED["C"] = saved("C")
main.start_live("C", ["Wall"])
sid = begin("Wall")
del SAVED["C"]
end(sid)
check(shows() == "off", f"a deleted effect: {shows()}")
reset()

# editing, a sensor by hand, the test jump
item = layered.default_item("wave", "Edited")
item["bind"] = {"brightness": {"sensor": {"entity": "sensor.x"}, "from": 0.2, "to": 1.0}}
sid = begin("Wall", "Tree", item=item)
item["brightness"] = 0.3
item["layers"][0]["type"] = "stripes"
item["layers"][0]["params"] = {}
main.api_tryon_update(sid, item)
check(all(st.scene.scene.item["layers"][0]["type"] == "stripes" for st in device.live_hosts.values()), "update: not applied")
main.api_tryon_manual(sid, main.LiveManual(name="brightness", value=0.7))
main.api_tryon_manual(sid, main.LiveManual(name="brightness", kick=True, value=0.7))
check(all(st.scene.scene.trk["brightness"].manual == 0.7 and st.scene.scene.trk["brightness"].count >= 1
          for st in device.live_hosts.values()), "manual value or test jump: not applied")
for case, call, code in (
    ("unknown input", lambda: main.api_tryon_manual(sid, main.LiveManual(name="nope")), 404),
    ("bad effect", lambda: main.api_tryon_update(sid, {"layers": []}), 400),
    ("unknown id", lambda: main.api_tryon_heartbeat("nope"), 404),
):
    try:
        call()
        bad.append(f"{case}: accepted")
    except HTTPException as exc:
        check(exc.status_code == code, f"{case}: {exc.status_code}")
check(all(st.thread.is_alive() for st in device.live_hosts.values()), "after updates: a stream died")
reset()

# a second start takes the garlands over
main.start_live("A", ["Wall"])
first = begin("Wall")
play("live:B")
kept = stream()
second = begin("Wall", "Tree")
check(first != second and stream() is kept and shows("tree-host") == "try-on", "second start: not taken over")
try:
    main.api_tryon_heartbeat(first)
    bad.append("second start: the first id still works")
except HTTPException:
    pass
check(main.api_tryon_stop(first) == {"stopped": False}, "second start: the first id stopped the try-on")
third = begin("Tree")
check(shows() == "B" and shows("tree-host") == "try-on", f"a garland left out: {shows()} / {shows('tree-host')}")
end(third)
check(shows("tree-host") == "off", f"third start: the tree shows {shows('tree-host')}")
reset()

# a garland that does not answer is reported and left out
tree.offline = True
out = main.api_tryon_start(main.TryStart(item=ITEM))
check([("error" in d) for d in out["devices"]] == [False, True] and shows() == "try-on", f"one offline: {out}")
check(not tryon.holds("tree-host"), "one offline: it is held")
reset()
wall.offline = tree.offline = True
try:
    main.api_tryon_start(main.TryStart(item=ITEM))
    bad.append("both offline: a try-on started")
except HTTPException as exc:
    check(exc.status_code == 502, f"both offline: {exc.status_code}")
reset()

# the lease
tryon.LEASE_S, tryon.CHECK_S = 0.6, 0.05
main.start_live("A", ["Wall"])
sid = begin("Wall")
for _ in range(5):
    time.sleep(0.25)
    main.api_tryon_heartbeat(sid)
check(shows() == "try-on", "lease: ended despite the heartbeat")
check(wait(lambda: shows() == "A"), f"lease: not ended without a heartbeat, shows {shows()}")
check(not tryon.holds("wall-host"), "lease: still held")
reset()

print("\n".join(bad) or "ALL OK")
sys.exit(1 if bad else 0)
