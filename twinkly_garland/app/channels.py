"""Channels: the Home Assistant signals that effects read, kept in one place.

A channel is an entity (and optionally an attribute) with the range that becomes 0..1, the smoothing, the event
threshold, the auto range and a default value. An effect only keeps the channel id of a sensor; the settings are filled in
when it is read (layered.hydrate, `expand`).

Stored in DATA_DIR/channels.json (next to settings.json).
"""
import hashlib
import json
import os
import re
import threading
import uuid
from pathlib import Path

DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
SCHEMA = 1

ENTITY_RE = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")
DEFAULT_ON_STATES = ["on", "home", "playing", "cleaning", "heat", "heating", "open", "detected"]
NAME_RE = re.compile(r"^[^\x00-\x1f]{1,48}$")


class ChannelError(ValueError):
    pass


# ---- one channel --------------------------------------------------------------------------------------------

def _num(d: dict, key: str, default: float) -> float:
    v = d.get(key)
    try:
        return float(default if v is None or v == "" else v)
    except (TypeError, ValueError):
        raise ChannelError(f"{key} must be a number") from None


def _entity(d: dict) -> str:
    entity = str(d.get("entity") or "").strip()
    if entity and not ENTITY_RE.match(entity):
        raise ChannelError("entity must look like sensor.power_total (or empty: the channel is not bound, its default value is used)")
    return entity


def _on_states(d: dict) -> list:
    on = d.get("on_states") or DEFAULT_ON_STATES
    if isinstance(on, str):
        on = [x.strip().lower() for x in on.split(",") if x.strip()]
    return [str(x).lower() for x in on]


def clean(d: dict) -> dict:
    """The fields of a value channel, validated (no id / name)."""
    lo, hi = _num(d, "min", 0), _num(d, "max", 1)
    if lo == hi:
        raise ChannelError("min and max must differ")
    return {"entity": _entity(d), "attribute": str(d.get("attribute") or "").strip(), "min": lo, "max": hi,
            "smooth": min(120.0, max(0.0, _num(d, "smooth", 2))), "default": min(1.0, max(0.0, _num(d, "default", 0.5))),
            "auto": bool(d.get("auto", False)), "span": max(0.0, _num(d, "span", 0.0)),
            "kick": min(0.5, max(0.02, _num(d, "kick", 0.12))), "on_states": _on_states(d)}


def merge_key(c: dict) -> tuple:
    """Two channels with the same key behave identically in every frame, so they are one channel. Everything that changes
    a frame is in it: entity, attribute, min, max, smooth, kick, and also auto, span, on_states and the default value."""
    return (c["entity"], c["attribute"], float(c["min"]), float(c["max"]), float(c["smooth"]), float(c["kick"]),
            bool(c["auto"]), float(c["span"]), tuple(c["on_states"]), float(c["default"]))


def key_hash(c: dict) -> str:
    return hashlib.sha1(repr(merge_key(c)).encode()).hexdigest()[:8]


def auto_name(c: dict, taken: set) -> str:
    """A name made from the entity (and attribute); the user can rename it."""
    base = (c["entity"].split(".", 1)[-1] if c["entity"] else "unbound").replace("_", " ")
    if c["attribute"]:
        base += " " + c["attribute"].replace("_", " ")
    base, n, name = base[:40], 2, base[:40]
    low = {t.lower() for t in taken}
    while name.lower() in low:
        name = f"{base} {n}"
        n += 1
    return name


FIELDS = ("entity", "attribute", "min", "max", "smooth", "default", "auto", "span", "kick", "on_states")


# ---- the store ----------------------------------------------------------------------------------------------

_lock = threading.RLock()
_state: dict | None = None


def _path() -> Path:
    return DATA_DIR / "channels.json"


def _write(state: dict) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _path().with_name("channels.json.tmp")
    tmp.write_text(json.dumps(state, indent=1))
    os.replace(tmp, _path())


def _load() -> dict:
    global _state
    with _lock:
        if _state is None:
            try:
                raw = json.loads(_path().read_text())
                items = raw.get("channels", []) if isinstance(raw, dict) else []
            except (OSError, ValueError):
                items = []
            items = [c for c in items if c.get("kind", "value") == "value"]  # not the theme channels of 0.38 and earlier
            _state = {"schema": SCHEMA, "channels": items}
        return _state


def reset_cache() -> None:
    global _state
    with _lock:
        _state = None


def _save() -> None:
    _write(_load())


def all_channels() -> list:
    return list(_load()["channels"])


def get(cid: str) -> dict | None:
    return next((c for c in _load()["channels"] if c["id"] == cid), None)


def _new_id(c: dict) -> str:
    cid = "c" + key_hash(c)
    while get(cid) is not None:
        cid = "c" + uuid.uuid4().hex[:8]
    return cid


def find_by_key(c: dict) -> dict | None:
    k = merge_key(c)
    return next((x for x in all_channels() if merge_key(x) == k), None)


def _add(c: dict, name: str | None = None) -> dict:
    with _lock:
        st = _load()
        taken = {x["name"] for x in st["channels"]}
        name = (name or "").strip() or auto_name(c, taken)
        if name.lower() in {t.lower() for t in taken}:
            raise ChannelError(f"a channel named {name!r} already exists")
        item = {"id": _new_id(c), "name": name, "kind": "value", **c}
        st["channels"].append(item)
        return item


def ensure(d: dict) -> str:
    """The id of a channel with exactly these settings: an existing one or a new one, saved."""
    c = clean(d)
    with _lock:
        found = find_by_key(c)
        if found:
            return found["id"]
        item = _add(c)
        _save()
        return item["id"]


# ---- editing (the API) --------------------------------------------------------------------------------------

def _check_name(name: str, cid: str | None) -> str:
    name = str(name or "").strip()
    if not NAME_RE.match(name):
        raise ChannelError("name: 1-48 characters")
    if any(c["name"].lower() == name.lower() and c["id"] != cid for c in all_channels()):
        raise ChannelError(f"a channel named {name!r} already exists")
    return name


def create(d: dict) -> dict:
    with _lock:
        c = clean(d)
        item = _add(c, _check_name(d["name"], None) if str(d.get("name") or "").strip() else None)
        _save()
        return item


def update(cid: str, d: dict) -> dict:
    with _lock:
        st = _load()
        cur = get(cid)
        if cur is None:
            raise ChannelError(f"unknown channel {cid!r}")
        name = _check_name(d["name"], cid) if "name" in d else cur["name"]
        new = {"id": cid, "name": name, "kind": "value", **clean({**{k: cur[k] for k in FIELDS}, **{k: d[k] for k in FIELDS if k in d}})}
        st["channels"][st["channels"].index(cur)] = new
        _save()
        return new


def delete(cid: str, users: dict) -> None:
    with _lock:
        cur = get(cid)
        if cur is None:
            raise ChannelError(f"unknown channel {cid!r}")
        used = users.get(cid)
        if used and used["scenes"]:
            raise ChannelError(f"the channel is used by: {', '.join(used['scenes'])}")
        _load()["channels"].remove(cur)
        _save()


# ---- expanding references ---------------------------------------------------------------------------------------

def expand(inputs: list) -> list:
    """Inputs `{name, channel}` -> the full input dicts an InputTracker takes (name = the alias)."""
    out = []
    for i in inputs:
        c = get(i["channel"])
        if c is None:
            raise ChannelError(f"input '{i['name']}': the channel {i['channel']!r} does not exist")
        out.append({"name": i["name"], "channel": c["id"], **{k: c[k] for k in FIELDS}})
    return out


# ---- usage, merging ---------------------------------------------------------------------------------------------

def describe(users: dict) -> list:
    """The channels for the UI: with the list of who uses them, the count and the "personal" mark (needed by one effect only)."""
    out = []
    for c in all_channels():
        u = users.get(c["id"], {"scenes": []})
        used = [{"type": "scene", "name": n} for n in sorted(u["scenes"])]
        out.append({**c, "used_by": used, "count": len(used), "personal": len(u["scenes"]) == 1})
    return out


def merge_preview(src: str, dst: str, users: dict) -> dict:
    a, b = get(src), get(dst)
    if a is None or b is None or src == dst:
        raise ChannelError("pick two different channels")
    u = users.get(src, {"scenes": []})
    diff = [{"field": k, "from": a[k], "into": b[k]} for k in FIELDS if a[k] != b[k]]
    return {"from": {"id": src, "name": a["name"]}, "into": {"id": dst, "name": b["name"]}, "diff": diff,
            "scenes": sorted(u["scenes"]), "identical": not diff}
