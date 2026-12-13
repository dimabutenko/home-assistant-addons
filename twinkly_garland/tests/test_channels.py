"""Channels: equal settings are one channel, usage, rename, delete, merge with a preview, the theme channels of 0.38 and
earlier. Run from twinkly_garland/: python tests/test_channels.py (no Home Assistant, no garland)."""
import json
import sys
import tempfile
from pathlib import Path

from harness import *  # noqa
from app import channels, hadata

bad = []


def fresh(tmp: str):
    channels.DATA_DIR = Path(tmp)
    channels.reset_cache()


def refused(what: str, fn, *args):
    try:
        fn(*args)
        bad.append(what)
    except channels.ChannelError:
        pass


# 1. settings that differ in any way are separate channels; the same settings are one; the file survives a restart
with tempfile.TemporaryDirectory() as tmp:
    fresh(tmp)
    if channels.all_channels():
        bad.append("fresh install: there are channels")
    base = {"entity": "sensor.house_power", "attribute": "", "min": 0, "max": 100, "smooth": 1, "default": 0.4, "auto": True, "kick": 0.1}
    variants = [base] + [{**base, **ch} for ch in ({"entity": "sensor.other"}, {"attribute": "a"}, {"min": 1}, {"max": 99}, {"smooth": 2}, {"default": 0.5},
                                                   {"auto": False}, {"kick": 0.2}, {"span": 5}, {"on_states": ["on"]})]
    ids = [channels.ensure(v) for v in variants]
    if len(set(ids)) != len(variants):
        bad.append("different settings were merged")
    if channels.ensure(dict(base)) != ids[0] or len(channels.all_channels()) != len(variants):
        bad.append("identical settings did not find their channel")
    names = [c["name"] for c in channels.all_channels()]
    if len({n.lower() for n in names}) != len(names):
        bad.append("channel names are not unique")
    fresh(tmp)
    if [c["id"] for c in channels.all_channels()] != ids:
        bad.append("the channels changed over a restart")

# 2. usage, personal, rename, delete, merge with a preview
with tempfile.TemporaryDirectory() as tmp:
    fresh(tmp)
    a = channels.ensure({"entity": "sensor.a", "min": 0, "max": 10, "smooth": 1})
    a2 = channels.create({"entity": "sensor.a", "min": 0, "max": 20, "smooth": 1})["id"]
    b = channels.ensure({"entity": "sensor.b", "min": 0, "max": 10})
    u = {a: {"scenes": ["Two", "One"]}, b: {"scenes": ["Two"]}, a2: {"scenes": ["Three"]}}
    d = {c["id"]: c for c in channels.describe(u)}
    if d[a]["count"] != 2 or d[a]["personal"] or [x["name"] for x in d[a]["used_by"]] != ["One", "Two"]:
        bad.append(f"usage of a shared channel: {d[a]['used_by']}")
    if d[b]["count"] != 1 or not d[b]["personal"]:       # one effect: personal
        bad.append(f"personal channel: {d[b]['count']} {d[b]['personal']}")
    p = channels.merge_preview(a2, a, u)
    if p["scenes"] != ["Three"] or [x["field"] for x in p["diff"]] != ["max"] or p["identical"]:
        bad.append(f"merge preview: {p}")
    refused("a channel in use was deleted", channels.delete, a, u)
    channels.delete(a2, {})
    channels.update(a, {"name": "House power"})
    refused("two channels got one name", channels.update, b, {"name": "house POWER"})
    if channels.get(a)["name"] != "House power" or channels.update(a, {"smooth": 3})["smooth"] != 3.0 or channels.get(a)["entity"] != "sensor.a":
        bad.append("rename / edit")
    refused("min == max accepted", channels.update, a, {"min": 5, "max": 5})
    refused("an unknown channel was expanded", channels.expand, [{"name": "x1", "channel": "nope"}])
    if channels.expand([{"name": "x1", "channel": a}])[0]["entity"] != "sensor.a":
        bad.append("expand")
    if hadata.read_input({"entity": "", "min": 0, "max": 1}) != (None, None):
        bad.append("an unbound channel read something")

# 3. the theme channels of 0.38 and earlier are not channels any more
with tempfile.TemporaryDirectory() as tmp:
    fresh(tmp)
    (Path(tmp) / "channels.json").write_text(json.dumps({"schema": 1, "channels": [
        {"id": "pace", "name": "Pace", "kind": "pace"}, {"id": "theme", "name": "Theme palette", "kind": "palette"},
        {"id": "c1", "name": "power", "kind": "value", "entity": "sensor.x"}]}))
    if [c["id"] for c in channels.all_channels()] != ["c1"]:
        bad.append(f"theme channels: {[c['id'] for c in channels.all_channels()]}")

print("\n".join(bad) or "ALL OK")
sys.exit(1 if bad else 0)
