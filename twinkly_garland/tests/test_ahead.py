"""Thumbnails computed ahead (app/ahead.py): what is missing is made, the rest is left alone, a change stops the pass.
Run: python tests/test_ahead.py"""
import sys
import time

from harness import *  # noqa
from app import ahead, device, hadata, layered

layout = [{"x": i / 40, "y": (i % 4) / 4, "z": 0} for i in range(40)]
device.render_layout = lambda dev, mapping="plane": layout
made, clip = [], layered.clip
layered.clip = lambda item, *a, **k: made.append(item["name"]) or clip(item, *a, **k)
ahead.IDLE_PAUSE = ahead.BUSY_PAUSE = 0.0
hadata.all_states = lambda: []
layered.seed_ready()
devices = [{"name": "a", "host": "a"}, {"name": "b", "host": "b"}]  # the same layout: the same pictures

bad = []
wanted, complete = ahead._wanted(devices)
ahead._wake.clear()
if not ahead.one_pass(devices) or not complete or len(made) != len(wanted):
    bad.append(f"the first pass: {len(made)} clips of {len(wanted)}")
every = {layered.clip_key(i, layered.layout_key(layout)) for i in layered.load() + layered.templates()}
if set(wanted) != every:
    bad.append("not every effect and template once")
made.clear()
item = layered.load()[0]
if not ahead.one_pass(devices) or made:
    bad.append(f"a second pass computed again: {made}")
if layered.clip_cached(item, layout)[1] is None or made:
    bad.append("the page computes a clip that was made ahead")

# the clip made ahead is the one the page would make
key = layered.clip_key(item, layered.layout_key(layout))
ahead_frames = layered._clip_read(key)
if ahead_frames != clip(item, layout, source=hadata.snapshot_source()):
    bad.append("the pause changes the picture")

# a change during a pass stops it
(layered.clips_dir() / key).unlink()
ahead.poke()
try:
    ahead.one_pass(devices)
    bad.append("a change does not stop the pass")
except ahead._Interrupted:
    pass
ahead._wake.clear()


def unreachable(dev, mapping="plane"):
    raise OSError("no garland")


device.render_layout = unreachable
if ahead.one_pass(devices):
    bad.append("an unreachable garland is not tried again")

# the thread: starts, makes the missing clip, stops
device.render_layout = lambda dev, mapping="plane": layout
ahead.SETTLE_S = 0.0
ahead.start(lambda: devices)
for _ in range(200):
    if (layered.clips_dir() / key).exists():
        break
    time.sleep(0.05)
else:
    bad.append("the thread made nothing")
ahead.stop()
if ahead._thread.is_alive():
    bad.append("the thread does not stop")

print("\n".join(bad) or "ok")
sys.exit(1 if bad else 0)
