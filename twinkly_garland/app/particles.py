"""Particle layers (prototype): objects that remember where they are, move and collide.

A formula computes every LED on its own, so it cannot make two balls bounce off each other. A ParticleScene keeps a
list of balls, moves them frame by frame and paints them on the real LED positions. It has the same face as
live.LiveScene (frame(), values(), theme), so live.LiveStream can stream it unchanged.

Units: the lit area is 1 high and `width` wide (the real proportions), speeds are in heights per second.
"""
import json
import math
import random
import time

import numpy as np

from . import channels, device, formula, hadata, palettes
from .live import InputTracker

SUBSTEP_S = 0.01  # the longest physics step: a fast ball must not jump through another one

DEFAULTS = {
    "count": 9,
    "radius": 0.075,
    "speed": 0.45,          # the speed a ball is pushed back to (keep_speed) and starts with
    "gravity": 0.0,         # downwards
    "wind": 0.0,            # to the right
    "bounce": 1.0,          # share of the speed kept after a hit (1 = elastic)
    "keep_speed": 0.8,      # how fast a ball returns to `speed` (0 = never, balls may come to rest)
    "trail_s": 0.18,        # how long a trail stays visible
    "on_hit": "spark",      # none | spark | swap (the balls exchange colours)
    "palette": "rainbow",
}

PRESETS = {
    "billiards": {},
    "drop": {"gravity": 1.6, "bounce": 0.9, "keep_speed": 0.0, "speed": 0.5, "on_hit": "swap", "trail_s": 0.1},
}


# what the editor shows: (name, label, min, max, step, may follow a sensor)
SCHEMA = [
    ("count", "How many balls", 1, 30, 1, False),
    ("radius", "Size", 0.03, 0.2, 0.005, False),
    ("speed", "Speed", 0.05, 1.5, 0.05, True),
    ("gravity", "Gravity", 0.0, 4.0, 0.1, True),
    ("wind", "Wind (left / right)", -2.0, 2.0, 0.1, True),
    ("bounce", "Bounciness", 0.5, 1.0, 0.01, True),
    ("keep_speed", "Never stop", 0.0, 3.0, 0.1, False),
    ("trail_s", "Trail, seconds", 0.0, 1.5, 0.02, True),
]
ON_HIT = ["none", "spark", "swap"]


def validate_item(item: dict) -> dict:
    """A saved particle effect: {name, params, bind: {param: {channel, from, to}}, kick: channel id or ""}."""
    name = str(item.get("name", "")).strip()
    if not name or len(name) > 32 or ":" in name:
        raise ValueError("the name must be 1 to 32 characters without ':'")
    src = item.get("params") or {}
    params = {}
    for key, _label, lo, hi, _step, _bindable in SCHEMA:
        params[key] = min(hi, max(lo, float(src.get(key, DEFAULTS[key]))))
    params["count"] = int(params["count"])
    params["on_hit"] = src.get("on_hit") if src.get("on_hit") in ON_HIT else DEFAULTS["on_hit"]
    params["palette"] = str(src.get("palette") or DEFAULTS["palette"])
    bindable = {s[0]: (s[2], s[3]) for s in SCHEMA if s[5]}
    bind = {}
    for key, b in (item.get("bind") or {}).items():
        if key in bindable and b.get("channel"):
            lo, hi = bindable[key]
            bind[key] = {"channel": str(b["channel"]), "from": min(hi, max(lo, float(b.get("from", lo)))),
                         "to": min(hi, max(lo, float(b.get("to", hi))))}
    return {"name": name, "params": params, "bind": bind, "kick": str(item.get("kick") or "")}


def defaults() -> list:
    return [validate_item({"name": "Billiard balls", "params": PRESETS["billiards"]}),
            validate_item({"name": "Falling balls", "params": PRESETS["drop"]})]


def _path():
    return device.DATA_DIR / "particles.json"


def load() -> list:
    try:
        return [validate_item(i) for i in json.loads(_path().read_text())]
    except FileNotFoundError:
        return defaults()


def save(items: list) -> list:
    clean = [validate_item(i) for i in items]
    if len({i["name"] for i in clean}) != len(clean):
        raise ValueError("two particle effects have the same name")
    _path().parent.mkdir(parents=True, exist_ok=True)
    _path().write_text(json.dumps(clean, indent=1))
    return clean


def get(name: str) -> dict | None:
    return next((i for i in load() if i["name"] == name), None)


def channel_ids(item: dict) -> set:
    return {b["channel"] for b in item["bind"].values()} | ({item["kick"]} if item["kick"] else set())


def build(item: dict, layout: list, source=None, history=None) -> "ParticleScene":
    """A scene from a saved effect: every channel it uses becomes an input (named by the channel id)."""
    item = validate_item(item)
    inputs = channels.expand([{"name": cid, "channel": cid} for cid in sorted(channel_ids(item))])
    return ParticleScene({"params": item["params"], "inputs": inputs, "kick": item["kick"] or None,
                          "bind": {k: (b["channel"], b["from"], b["to"]) for k, b in item["bind"].items()}},
                         layout, source=source, history=history)


class ParticleScene:
    def __init__(self, spec: dict, layout: list, source=None, history=None, seed: int | None = None):
        """spec: {"params": {...see DEFAULTS}, "inputs": [...as in a formula], "bind": {param: (input, at_0, at_1)},
        "kick": input name whose jump throws the balls up}"""
        self.p = {**DEFAULTS, **spec.get("params", {})}
        self.bind = spec.get("bind", {})
        self.kick_input = spec.get("kick")
        self.inputs = spec.get("inputs", [])
        self.theme = {"palette": self.p["palette"], "pace": 1.0}
        self.shade = getattr(layout, "shade", None)
        self.rng = random.Random(seed)

        xs = np.array([c["x"] for c in layout], dtype=np.float64)
        ys = np.array([c["y"] for c in layout], dtype=np.float64)
        x0, x1, y0, y1 = getattr(layout, "box", None) or (xs.min(), xs.max(), ys.min(), ys.max())
        h = (y1 - y0) or 1.0
        self.led = np.column_stack(((xs - x0) / h, (ys - y0) / h))
        self.width = (x1 - x0) / h or 1.0
        self.buf = np.zeros((len(layout), 3))

        self.source = source or hadata.read_input
        self.t0 = time.time()
        self.last = None
        self.trk = {i["name"]: InputTracker(i, self.t0) for i in self.inputs}
        if history is None and hadata.available():
            history = lambda i: hadata.history(i["entity"], InputTracker.WINDOW_S / 60)  # noqa: E731
        for i in self.inputs:
            if history and i.get("auto"):
                try:
                    self.trk[i["name"]].seed(history(i), self.t0)
                except Exception:  # without history the range settles by itself
                    pass
        self.kicks_seen = 0
        self.sparks = []  # [x, y, age, colour]
        self._spawn()

    # -- the balls --------------------------------------------------------------------------------------------
    def _spawn(self):
        n, r = int(self.p["count"]), float(self.p["radius"])
        self.jit = np.array([self.rng.uniform(0.8, 1.2) for _ in range(n)])  # every ball a bit bigger or smaller
        self.rad = r * self.jit
        self.pos = np.zeros((n, 2))
        for i in range(n):
            for _ in range(50):  # a free place if there is one
                at = np.array([self.rng.uniform(r, max(r, self.width - r)), self.rng.uniform(r, 1 - r)])
                if i == 0 or np.all(np.linalg.norm(self.pos[:i] - at, axis=1) > self.rad[:i] + self.rad[i]):
                    break
            self.pos[i] = at
        ang = np.array([self.rng.uniform(0, math.tau) for _ in range(n)])
        self.vel = np.column_stack((np.cos(ang), np.sin(ang))) * float(self.p["speed"])
        self.tone = np.array([(i + 0.5) / n for i in range(n)])  # the place of every ball in the palette
        self.recolor(palettes.get(self.theme["palette"]))

    def recolor(self, pal):
        self.col = np.array([pal.at(t) for t in self.tone], dtype=np.float64)

    def resize(self, count: int, radius: float):
        """Another number or size of the balls while they move (the others stay where they are)."""
        n, old = max(1, int(round(count))), len(self.pos)
        if n < old:
            self.jit, self.pos, self.vel, self.tone, self.col = (a[:n] for a in (self.jit, self.pos, self.vel, self.tone, self.col))
        elif n > old:
            new = n - old
            ang = np.array([self.rng.uniform(0, math.tau) for _ in range(new)])
            self.jit = np.concatenate((self.jit, [self.rng.uniform(0.8, 1.2) for _ in range(new)]))
            self.pos = np.concatenate((self.pos, [[self.rng.uniform(0, self.width), self.rng.uniform(0, 1)] for _ in range(new)]))
            self.vel = np.concatenate((self.vel, np.column_stack((np.cos(ang), np.sin(ang))) * float(self.p["speed"])))
            self.tone = np.concatenate((self.tone, [(i + 0.5) / n for i in range(old, n)]))
            self.col = np.concatenate((self.col, np.full((new, 3), 255.0)))
        self.rad = radius * self.jit

    def param(self, name: str) -> float:
        """A parameter: the value of the bound input mapped onto its range, or the fixed value."""
        if name in self.bind:
            inp, lo, hi = self.bind[name]
            return lo + (hi - lo) * self.trk[inp].value
        return float(self.p[name])

    def step(self, dt: float):
        steps = max(1, math.ceil(dt / SUBSTEP_S))
        h = dt / steps
        acc = np.array([self.param("wind"), -self.param("gravity")])
        speed, keep, e = self.param("speed"), self.param("keep_speed"), self.param("bounce")
        for _ in range(steps):
            self.vel += acc * h
            if keep > 0:
                v = np.linalg.norm(self.vel, axis=1)
                want = v + (speed - v) * min(1.0, keep * h)
                self.vel *= (want / np.maximum(v, 1e-9))[:, None]
            self.pos += self.vel * h
            self._collide(e)
            self._walls(e)  # last: a hit must not push a ball out of the lit area
        g = self.param("gravity")
        if g > 0 and keep <= 0:
            self._relaunch(g)

    def _relaunch(self, g: float):
        """A ball that has come to rest on the floor jumps again, to a random height."""
        # only the vertical speed counts: a ball rolling along the floor never stops sideways (there is no friction)
        resting = (self.pos[:, 1] <= self.rad + 0.01) & (np.abs(self.vel[:, 1]) < 0.25)
        for i in np.nonzero(resting)[0]:
            self.vel[i] = (self.rng.uniform(-0.3, 0.3), math.sqrt(2 * g * self.rng.uniform(0.4, 0.85)))

    def _walls(self, e: float):
        for axis, size in ((0, self.width), (1, 1.0)):
            lo = self.rad
            hi = np.maximum(self.rad, size - self.rad)
            under, over = self.pos[:, axis] < lo, self.pos[:, axis] > hi
            self.vel[under, axis] = np.abs(self.vel[under, axis]) * e
            self.vel[over, axis] = -np.abs(self.vel[over, axis]) * e
            self.pos[:, axis] = np.clip(self.pos[:, axis], lo, hi)

    def _collide(self, e: float):
        d = self.pos[None, :, :] - self.pos[:, None, :]  # d[i, j] = from i to j
        dist = np.hypot(d[..., 0], d[..., 1])
        near = np.triu(dist < self.rad[:, None] + self.rad[None, :], 1)
        for i, j in zip(*np.nonzero(near)):
            gap = dist[i, j]
            nrm = d[i, j] / gap if gap > 1e-9 else np.array([1.0, 0.0])
            mi, mj = self.rad[i] ** 2, self.rad[j] ** 2
            overlap = self.rad[i] + self.rad[j] - gap
            self.pos[i] -= nrm * overlap * mj / (mi + mj)
            self.pos[j] += nrm * overlap * mi / (mi + mj)
            closing = float(np.dot(self.vel[i] - self.vel[j], nrm))
            if closing <= 0:
                continue  # already flying apart
            impulse = (1 + e) * closing / (1 / mi + 1 / mj)
            self.vel[i] -= nrm * impulse / mi
            self.vel[j] += nrm * impulse / mj
            self._hit(i, j, self.pos[i] + nrm * self.rad[i])

    def _hit(self, i: int, j: int, at):
        if self.p["on_hit"] == "swap":
            self.col[[i, j]] = self.col[[j, i]]
            self.tone[[i, j]] = self.tone[[j, i]]
        elif self.p["on_hit"] == "spark" and len(self.sparks) < 24:
            self.sparks.append([at[0], at[1], 0.0, (self.col[i] + self.col[j]) / 2])

    def throw(self):
        """A jump of the kick input: every ball is thrown upwards."""
        for i in range(len(self.vel)):
            self.vel[i] = (self.rng.uniform(-0.4, 0.4), self.rng.uniform(0.9, 1.5))

    # -- the picture ------------------------------------------------------------------------------------------
    def _disk(self, x: float, y: float, r: float, soft: float = 0.03) -> np.ndarray:
        d = np.hypot(self.led[:, 0] - x, self.led[:, 1] - y)
        return np.clip((r + soft - d) / (2 * soft), 0.0, 1.0)

    def paint(self, dt: float) -> bytes:
        trail = float(self.p["trail_s"])
        self.buf *= math.exp(-dt / trail) if trail > 0 else 0.0
        for (x, y), r, col in zip(self.pos, self.rad, self.col):
            a = self._disk(x, y, r)[:, None]
            self.buf = self.buf * (1 - a) + col * a
        alive = []
        for s in self.sparks:
            s[2] += dt
            fade = 1 - s[2] / 0.35
            if fade <= 0:
                continue
            alive.append(s)
            ring = self._disk(s[0], s[1], 0.05 + s[2] * 0.5) - self._disk(s[0], s[1], s[2] * 0.5 - 0.01)
            a = (np.clip(ring, 0, 1) * fade)[:, None]
            self.buf = self.buf * (1 - a) + (s[3] * 0.3 + 255 * 0.7) * a
        self.sparks = alive
        out = np.clip(self.buf, 0, 255).astype(np.uint8).tobytes()
        return formula.apply_shade(out, self.shade) if self.shade else out

    def frame(self, now: float | None = None) -> bytes:
        now = time.time() if now is None else now
        dt = 0.05 if self.last is None else max(0.001, min(0.25, now - self.last))
        self.last = now
        for inp in self.inputs:
            raw, _norm = self.source(inp)
            self.trk[inp["name"]].update(raw, dt, now)
        if self.kick_input and self.trk[self.kick_input].count != self.kicks_seen:
            self.kicks_seen = self.trk[self.kick_input].count
            self.throw()
        self.step(dt)
        return self.paint(dt)

    def set_manual(self, name: str, value) -> None:
        self.trk[name].manual = None if value is None else min(1.0, max(0.0, float(value)))

    def fire(self, name: str) -> None:
        self.trk[name].fire(time.time())

    def values(self) -> dict:
        return {n: {"raw": t.raw, "value": round(t.value, 3), "kick": round(t.kick, 2), "count": t.count} for n, t in self.trk.items()}
