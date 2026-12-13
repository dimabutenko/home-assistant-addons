"""Layers of the wizard that remember where things are: particles (snow, fireworks, meteors, fireflies, confetti) and
simulations (water, lava lamp, fire, aurora).

Every class has the face of a layer of layered.py: render(values, choices, palette, el, dt, thrown) returns the colours of
all LEDs as an (n, 3) float array. `values` are the sliders (a sensor may move any of them), `thrown` is a jump of the
event sensor. Speeds are integrated step by step, so a speed that follows a sensor never jumps.

Units: the lit area is 1 high and `width` wide (the real proportions), y goes up.
"""
import math

import numpy as np

SOFT = 0.02  # the soft edge of a dot: less than the distance between two LEDs flickers as it moves


def _p(key, label, lo, hi, step, default):
    return {"key": key, "label": label, "min": lo, "max": hi, "step": step, "default": default}


def _extra(key, label, lo, hi, step, default):
    """A setting that changes what a layer draws; at its default the picture is the plain one. Variations leave it alone."""
    return {**_p(key, label, lo, hi, step, default), "extra": True}


class _Sim:
    def __init__(self, layout: list, seed=None):
        xs = np.array([c["x"] for c in layout], dtype=np.float64)
        ys = np.array([c["y"] for c in layout], dtype=np.float64)
        x0, x1, y0, y1 = getattr(layout, "box", None) or (xs.min(), xs.max(), ys.min(), ys.max())
        h = (y1 - y0) or 1.0
        self.x = (xs - x0) / h
        self.y = (ys - y0) / h
        self.width = float((x1 - x0) / h or 1.0)
        self.n = len(layout)
        self.rng = np.random.default_rng(seed)
        self._pal = None
        self._lut = None

    def lut(self, pal, v) -> np.ndarray:
        """Colours of the palette at v (0..1, clamped)."""
        if pal is not self._pal:
            self._pal, self._lut = pal, np.array(pal.lut, dtype=np.float64)
        return self._lut[(np.clip(v, 0.0, 1.0) * 255 + 0.5).astype(int)]

    def dots(self, px, py, radius) -> np.ndarray:
        """How much every LED is covered by every dot: (LEDs, dots), 0..1."""
        d = np.hypot(self.x[:, None] - px[None, :], self.y[:, None] - py[None, :])
        return np.clip((radius + SOFT - d) / (2 * SOFT), 0.0, 1.0)

    def paint_dots(self, px, py, radius, colors, level=1.0) -> np.ndarray:
        """Soft dots of their own colours on black; where they overlap the brightest wins."""
        if not len(px):
            return np.zeros((self.n, 3))
        a = self.dots(px, py, radius) * level
        best = a.argmax(axis=1)
        return colors[best] * a[np.arange(self.n), best][:, None]

    def random(self, lo, hi, n) -> np.ndarray:
        return self.rng.uniform(lo, hi, n)


def _fit(arr: np.ndarray, n: int, make) -> np.ndarray:
    """The array cut or grown to n rows; the rows that stay are not touched."""
    return arr[:n] if len(arr) >= n else np.concatenate((arr, make(n - len(arr))))


# ---- particles -----------------------------------------------------------------------------------------------

class Snow(_Sim):
    """Flakes fall and sway; where they land a drift grows, which melts slowly. A jump blows the drift up."""
    PILE_COLUMNS = 24
    PILE_MAX = 0.45

    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.pos = np.zeros((0, 2))
        self.own = np.zeros((0, 3))  # speed factor, phase of the sway, place in the palette
        self.pile = np.zeros(self.PILE_COLUMNS)
        self.gust = 0.0
        self.t = 0.0

    def render(self, v, choices, pal, el, dt, thrown):
        n, size = int(round(v["count"])), v["size"]
        self.pos = _fit(self.pos, n, lambda k: np.column_stack((self.random(0, self.width, k), self.random(0, 1.1, k))))
        self.own = _fit(self.own, n, lambda k: np.column_stack((self.random(0.6, 1.4, k), self.random(0, math.tau, k), self.random(0.55, 1.0, k))))
        dt = min(dt, 0.25)
        self.t += dt
        if thrown:
            self.gust = 1.0
            self.pile *= 0.25
        self.gust *= math.exp(-dt / 0.6)
        self.pos[:, 0] = (self.pos[:, 0] + (v["wind"] + 0.06 * np.sin(self.t * 1.7 + self.own[:, 1])) * dt) % self.width
        self.pos[:, 1] += (self.gust * 1.8 - v["speed"]) * self.own[:, 0] * dt
        column = np.minimum((self.pos[:, 0] / self.width * self.PILE_COLUMNS).astype(int), self.PILE_COLUMNS - 1)
        landed = self.pos[:, 1] <= self.pile[column]
        for c in column[landed]:
            self.pile[c] += v["pile"] * size * 2
        k = int(landed.sum())
        if k:
            self.pos[landed] = np.column_stack((self.random(0, self.width, k), self.random(1.0, 1.15, k)))
        smooth = np.convolve(np.pad(self.pile, 1, mode="edge"), [0.2, 0.6, 0.2], mode="valid")
        self.pile = np.clip(self.pile + (smooth - self.pile) * min(1.0, dt * 3) - v["melt"] * 0.008 * dt, 0.0, self.PILE_MAX)

        out = self.paint_dots(self.pos[:, 0], self.pos[:, 1], size, self.lut(pal, self.own[:, 2]))
        top = np.interp(self.x, (np.arange(self.PILE_COLUMNS) + 0.5) * self.width / self.PILE_COLUMNS, self.pile)
        a = np.where(top > 0.004, np.clip((top - self.y) / (2 * SOFT) + 0.5, 0.0, 1.0), 0.0)[:, None]
        return out * (1 - a) + self.lut(pal, np.array(0.85)) * a


class Fireworks(_Sim):
    """Rockets rise and burst into sparks. A jump fires a salvo of three."""
    MAX_SPARKS = 400

    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.rockets = []  # [x, y, speed up, height of the burst, place in the palette]
        self.sparks = np.zeros((0, 6))  # x, y, vx, vy, age (0..1), place in the palette
        self.buf = np.zeros((self.n, 3))
        self.due = 1.0
        self.waves = []  # [x, y, age, place in the palette] of the rings without rockets
        self.crackle, self.crackle_at = np.zeros(self.n), 0.0

    def _rings(self, v, pal, dt, thrown):
        """Instead of rockets: a ring runs out from a random point and leaves fast coloured crackle behind."""
        self.due += v["rate"] * dt
        new = int(self.due)
        self.due -= new
        for _ in range(new + (3 if thrown else 0)):
            self.waves.append([float(self.rng.uniform(0.2, 0.8)) * self.width, float(self.rng.uniform(0.25, 0.8)), 0.0,
                               float(self.rng.random())])
        self.crackle_at -= dt
        if self.crackle_at <= 0:
            self.crackle_at = 1 / 9
            self.crackle = 0.25 + 1.6 * self.rng.random(self.n) ** 2
        out = np.zeros((self.n, 3))
        for w in self.waves:
            w[2] += dt
            behind = v["power"] * w[2] - np.hypot(self.x - w[0], self.y - w[1])
            glow = np.where(behind > 0, np.exp(-np.maximum(behind, 0) * 7), 0.0) * max(0.0, 1 - w[2] / 2.4)
            glow = np.clip(glow * self.crackle, 0, 1)[:, None]
            out += (self.lut(pal, np.array(w[3])) - out) * glow
            front = np.exp(-((behind / (2 * SOFT)) ** 2)) * max(0.0, 1 - w[2] / 1.5)
            out += (255 - out) * front[:, None]
        self.waves = [w for w in self.waves if w[2] < 2.4][-6:]
        return out

    def _launch(self):
        top = float(self.rng.uniform(0.55, 0.9))
        self.rockets.append([float(self.rng.uniform(0.15, 0.85)) * self.width, 0.0, float(self.rng.uniform(1.1, 1.5)), top,
                             float(self.rng.uniform(0.2, 1.0))])

    def render(self, v, choices, pal, el, dt, thrown):
        dt = min(dt, 0.25)
        if v["rings"] > 0.5:
            return self._rings(v, pal, dt, thrown)
        self.due += v["rate"] * dt
        while self.due >= 1.0:
            self.due -= 1.0
            self._launch()
        if thrown:
            for _ in range(3):
                self._launch()
        flying, burst = [], []
        for r in self.rockets:
            r[1] += r[2] * dt
            (burst if r[1] >= r[3] else flying).append(r)
        self.rockets = flying[-12:]
        for x, y, _speed, _top, tone in burst:
            k = int(round(v["sparks"]))
            ang = self.random(0, math.tau, k)
            out = v["power"] * np.sqrt(self.random(0.15, 1.0, k))
            new = np.column_stack((np.full(k, x), np.full(k, y), np.cos(ang) * out, np.sin(ang) * out, self.random(0.0, 0.3, k),
                                   np.clip(tone + self.random(-0.08, 0.08, k), 0, 1)))
            self.sparks = np.concatenate((self.sparks, new))[-self.MAX_SPARKS:]
        s = self.sparks
        s[:, 0:2] += s[:, 2:4] * dt
        s[:, 2:4] *= math.exp(-1.2 * dt)  # the air
        s[:, 3] -= v["gravity"] * dt
        s[:, 4] += dt / 1.4
        self.sparks = s = s[s[:, 4] < 1.0]

        self.buf *= math.exp(-dt / v["trail"]) if v["trail"] > 0 else 0.0
        now = self.paint_dots(s[:, 0], s[:, 1], v["size"], self.lut(pal, s[:, 5]), np.clip(1.6 * (1 - s[:, 4]), 0, 1))
        if self.rockets:
            r = np.array(self.rockets)
            white = np.full((len(r), 3), 230.0)
            now = np.maximum(now, self.paint_dots(r[:, 0], r[:, 1], v["size"], white))
        self.buf = np.maximum(self.buf, now)
        return self.buf.copy()


class Meteors(_Sim):
    """Bright heads with long tails fly across. A jump adds a shower of them."""

    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.m = np.zeros((0, 4))  # x, y, speed factor, place in the palette
        self.extra = np.zeros((0, 4))

    def _new(self, k: int, d: np.ndarray) -> np.ndarray:
        """Meteors on their way into the picture, at different distances from it."""
        diag = math.hypot(self.width, 1.0)
        side = np.array([-d[1], d[0]])
        across = self.random(-diag / 2, diag / 2, k)[:, None] * side
        back = (diag / 2 + self.random(0, diag, k))[:, None] * d
        at = np.array([self.width / 2, 0.5]) + across - back
        return np.column_stack((at, self.random(0.7, 1.3, k), self.random(0.2, 1.0, k)))

    def render(self, v, choices, pal, el, dt, thrown):
        dt = min(dt, 0.25)
        angle = v["angle"] * math.tau
        d = np.array([math.sin(angle), -math.cos(angle)])  # 0 turns = straight down
        n, tail, size = int(round(v["count"])), v["tail"], v["size"]
        self.m = _fit(self.m, n, lambda k: self._new(k, d))
        if thrown:
            self.extra = np.concatenate((self.extra, self._new(8, d)))[-24:]
        centre = np.array([self.width / 2, 0.5])
        limit = math.hypot(self.width, 1.0) / 2 + tail
        for group in (self.m, self.extra):
            group[:, 0:2] += d * (v["speed"] * group[:, 2] * dt)[:, None]
        gone = (self.m[:, 0:2] - centre) @ d > limit
        if gone.any():
            self.m[gone] = self._new(int(gone.sum()), d)
        self.extra = self.extra[(self.extra[:, 0:2] - centre) @ d <= limit]
        all_ = np.concatenate((self.m, self.extra))

        rx, ry = self.x[:, None] - all_[None, :, 0], self.y[:, None] - all_[None, :, 1]
        behind = -(rx * d[0] + ry * d[1])
        across = np.abs(rx * d[1] - ry * d[0])
        body = np.where((behind >= 0) & (behind <= tail), np.clip(1 - behind / tail, 0, 1) ** 1.1, 0.0)
        body = body * np.clip((size * (1 - 0.6 * np.clip(behind / tail, 0, 1)) + SOFT - across) / (2 * SOFT), 0, 1)
        head = np.clip((size * 1.3 + SOFT - np.hypot(rx, ry)) / (2 * SOFT), 0, 1)
        a = np.maximum(body, head)
        best = a.argmax(axis=1)
        rows = np.arange(self.n)
        col = self.lut(pal, all_[:, 3])[best]
        white = (head[rows, best] * 0.6)[:, None]
        return (col * (1 - white) + 255 * white) * a[rows, best][:, None]


class Fireflies(_Sim):
    """Lights that wander and blink. `sync` makes them fall into one rhythm. A jump lights them all."""

    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.s = np.zeros((0, 6))  # x, y, direction, phase of the blink, rate factor, place in the palette
        self.flash = 0.0

    def render(self, v, choices, pal, el, dt, thrown):
        dt = min(dt, 0.25)
        n = int(round(v["count"]))
        self.s = _fit(self.s, n, lambda k: np.column_stack((self.random(0, self.width, k), self.random(0, 1, k), self.random(0, math.tau, k),
                                                            self.random(0, 1, k), self.random(0.85, 1.15, k), self.random(0.65, 1.0, k))))
        s = self.s
        s[:, 2] += self.rng.normal(0, 1.8 * math.sqrt(dt), n)
        s[:, 0] += np.cos(s[:, 2]) * v["speed"] * dt
        s[:, 1] += np.sin(s[:, 2]) * v["speed"] * dt
        for axis, size in ((0, self.width), (1, 1.0)):
            out = (s[:, axis] < 0) | (s[:, axis] > size)
            s[out, 2] += math.pi
            s[:, axis] = np.clip(s[:, axis], 0, size)
        pull = np.sin(math.tau * (s[None, :, 3] - s[:, None, 3])).mean(axis=1)
        s[:, 3] = (s[:, 3] + (v["blink"] * s[:, 4] + v["sync"] * pull) * dt) % 1.0
        if thrown:
            self.flash = 1.0
            s[:, 3] = 0.0
        self.flash *= math.exp(-dt / 0.5)
        level = np.clip(0.08 + 0.92 * np.maximum(np.cos(math.tau * s[:, 3]), 0) ** 4 + self.flash, 0, 1)
        d = np.hypot(self.x[:, None] - s[None, :, 0], self.y[:, None] - s[None, :, 1])
        core = np.clip((v["size"] + SOFT - d) / (2 * SOFT), 0, 1)
        halo = np.exp(-(d / (v["size"] * 2.5)) ** 2) * 0.35
        a = np.maximum(core, halo) * level[None, :]
        best = a.argmax(axis=1)
        return self.lut(pal, s[:, 5])[best] * a[np.arange(self.n), best][:, None]


class Confetti(_Sim):
    """Round spots of all colours that swell and fade, each time at a new place. A jump throws a handful more."""

    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.s = np.zeros((0, 4))  # x, y, age (0..1), place in the palette
        self.extra = np.zeros((0, 4))

    def _new(self, k: int, ages: np.ndarray) -> np.ndarray:
        return np.column_stack((self.random(0, self.width, k), self.random(0, 1, k), ages, self.random(0, 1, k)))

    def render(self, v, choices, pal, el, dt, thrown):
        dt = min(dt, 0.25)
        self.s = _fit(self.s, int(round(v["count"])), lambda k: self._new(k, self.random(0, 1, k)))
        self.s[:, 2] += v["speed"] * dt
        self.extra[:, 2] += max(0.5, v["speed"]) * dt
        gone = self.s[:, 2] >= 1.0
        if gone.any():
            self.s[gone] = self._new(int(gone.sum()), self.s[gone, 2] % 1.0)
        if thrown:
            self.extra = np.concatenate((self.extra, self._new(12, self.random(0.0, 0.2, 12))))[-36:]
        self.extra = self.extra[self.extra[:, 2] < 1.0]
        s = np.concatenate((self.s, self.extra))
        d2 = (self.x[:, None] - s[None, :, 0]) ** 2 + (self.y[:, None] - s[None, :, 1]) ** 2
        a = np.exp(-d2 / (2 * v["size"] ** 2)) * np.sin(math.pi * s[None, :, 2]) ** 2
        best = a.argmax(axis=1)
        return self.lut(pal, s[:, 3])[best] * a[np.arange(self.n), best][:, None]


# ---- simulations ---------------------------------------------------------------------------------------------

class _Grid(_Sim):
    """A simulation on a grid over the lit area; row 0 is the bottom."""

    def __init__(self, layout, rows: int, max_columns: int, seed=None):
        super().__init__(layout, seed)
        self.rows = rows
        self.cols = int(min(max_columns, max(8, round(rows * self.width))))
        gx = np.clip(self.x / self.width * (self.cols - 1), 0, self.cols - 1)
        gy = np.clip(self.y * (rows - 1), 0, rows - 1)
        self.c0, self.r0 = np.minimum(gx.astype(int), self.cols - 2), np.minimum(gy.astype(int), rows - 2)
        self.fx, self.fy = gx - self.c0, gy - self.r0
        self.due = 0.0

    def sample(self, g: np.ndarray) -> np.ndarray:
        r, c, fx, fy = self.r0, self.c0, self.fx, self.fy
        return ((g[r, c] * (1 - fx) + g[r, c + 1] * fx) * (1 - fy) + (g[r + 1, c] * (1 - fx) + g[r + 1, c + 1] * fx) * fy)

    def steps(self, per_second: float, dt: float) -> int:
        self.due += per_second * min(dt, 0.25)
        k = int(self.due)
        self.due -= k
        return k


class Water(_Grid):
    """Drops fall on water: rings spread, come back from the edges and add up. A jump is a big splash."""

    def __init__(self, layout, seed=None):
        super().__init__(layout, 32, 80, seed)
        self.u = np.zeros((self.rows, self.cols))
        self.was = np.zeros((self.rows, self.cols))
        self.until_drop = 0.0
        self.falling = []  # [column, row it hits, time left]
        gy, gx = np.mgrid[0:self.rows, 0:self.cols]
        self.gy, self.gx = gy, gx

    def _splash(self, c: float, r: float, size: float, strength: float):
        radius = max(1.0, size * self.rows)
        self.u -= strength * np.exp(-((self.gx - c) ** 2 + (self.gy - r) ** 2) / radius ** 2)

    def render(self, v, choices, pal, el, dt, thrown):
        self.until_drop -= v["rate"] * min(dt, 0.25)
        while self.until_drop <= 0:
            self.until_drop += float(self.rng.uniform(0.5, 1.5))
            self.falling.append([float(self.rng.uniform(1, self.cols - 2)), float(self.rng.uniform(1, self.rows - 2)), 0.25])
        for drop in self.falling:
            drop[2] -= dt
            if drop[2] <= 0:
                self._splash(drop[0], drop[1], v["size"], 1.0)
        self.falling = [d for d in self.falling if d[2] > 0]
        if thrown:
            self._splash(self.cols / 2, self.rows / 2, v["size"] * 2.5, 2.5)
        keep = math.exp(-1.0 / (40.0 * v["calm"]))
        for _ in range(self.steps(40.0 * v["speed"], dt)):
            p = np.pad(self.u, 1, mode="edge")
            lap = p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] - 4 * self.u
            self.u, self.was = (2 * self.u - self.was + 0.25 * lap) * keep, self.u
        h = self.sample(self.u) * v["contrast"] * 3
        light = np.clip(v["glow"] + np.abs(h), 0, 1)
        out = self.lut(pal, 0.5 + 0.5 * h) * light[:, None]
        for c, r, left in self.falling:  # the drop on its way down
            x = c / (self.cols - 1) * self.width
            y = r / (self.rows - 1) + left * 1.6
            a = self.dots(np.array([x]), np.array([y]), 0.012)[:, 0]
            out = np.maximum(out, 200.0 * a[:, None])
        return out


class Lava(_Sim):
    """Big soft drops rise and sink, merge and part. A jump makes them boil up for a moment."""

    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.b = np.zeros((0, 6))  # column (0..1), phase up, phase sideways, speed factor, size factor, place in the palette
        self.boil = 0.0

    def render(self, v, choices, pal, el, dt, thrown):
        dt = min(dt, 0.25)
        n = int(round(v["count"]))
        self.b = _fit(self.b, n, lambda k: np.column_stack((self.random(0.1, 0.9, k), self.random(0, math.tau, k), self.random(0, math.tau, k),
                                                            self.random(0.5, 1.5, k), self.random(0.7, 1.3, k), self.random(0, 1, k))))
        if thrown:
            self.boil = 1.0
        self.boil *= math.exp(-dt / 1.5)
        b = self.b
        pace = v["speed"] * (1 + 6 * self.boil) * b[:, 3] * dt
        b[:, 1] += pace * 2.2
        b[:, 2] += pace * 1.3
        x = b[:, 0] * self.width + 0.12 * np.sin(b[:, 2])
        y = 0.5 + 0.48 * np.sin(b[:, 1])
        r = v["size"] * b[:, 4]
        d2 = (self.x[:, None] - x[None, :]) ** 2 + ((self.y[:, None] - y[None, :]) * 0.85) ** 2
        w = (r[None, :] ** 2 / (d2 + 1e-4)) ** 1.5
        field = w.sum(axis=1)
        tone = (w * b[None, :, 5]).sum(axis=1) / field
        edge = 0.05 + v["soft"] * 0.85
        inside = np.clip((field - (1 - edge)) / (2 * edge), 0, 1)
        inside = (inside * inside * (3 - 2 * inside))[:, None]
        back = self.lut(pal, np.array(0.12)) * v["glow"]
        return back * (1 - inside) + self.lut(pal, 0.4 + 0.6 * tone) * inside


class Fire(_Grid):
    """Heat that starts at the bottom, rises, spreads and cools; embers fly off. A jump is a flare."""

    def __init__(self, layout, seed=None):
        super().__init__(layout, 24, 64, seed)
        self.heat = np.zeros((self.rows, self.cols))
        self.fuel = self.rng.uniform(0, 1, self.cols)
        self.embers = np.zeros((0, 3))  # x, y, age (0..1)
        self.flare = 0.0
        air = self.rng.uniform(0, 1, (self.rows * 3, self.cols))
        for axis in (0, 1, 0):
            air = (air + np.roll(air, 1, axis) + np.roll(air, -1, axis)) / 3
        self.air = ((air - air.min()) / (air.max() - air.min())) ** 2 * 3  # mean about 0.7: mostly warm, some cold patches
        self.tick = 0

    def _step(self, v):
        self.fuel += (self.rng.uniform(-0.6, 2.2, self.cols) - self.fuel) * 0.2
        base = np.clip(self.fuel * v["fuel"] * 1.3 + self.flare, 0, 1.3)
        g = np.vstack((base, base, self.heat))  # two rows of fuel under the picture
        side = np.pad(g, ((0, 0), (1, 1)), mode="edge")
        up = (side[1:-1, :-2] + side[1:-1, 1:-1] * 2 + side[1:-1, 2:]) / 4 * 0.7 + g[:-2] * 0.3
        self.tick += 1
        patch = self.air[(np.arange(self.rows) - self.tick // 2) % len(self.air)]  # rises at half the speed of the heat
        cool = (patch * 1.5 + self.rng.uniform(0, 0.5, up.shape)) / (self.rows * v["height"])
        self.heat = np.clip(up[:self.rows] - cool, 0, 1.3)
        if self.rng.uniform() < abs(v["wind"]):
            self.heat = np.roll(self.heat, 1 if v["wind"] > 0 else -1, axis=1)
            self.heat[:, 0 if v["wind"] > 0 else -1] *= 0.5

    def render(self, v, choices, pal, el, dt, thrown):
        if thrown:
            self.flare = 1.0
        self.flare *= math.exp(-min(dt, 0.25) / 0.5)
        for _ in range(self.steps(24.0 * v["speed"], dt)):
            self._step(v)
        heat = self.sample(self.heat)
        out = self.lut(pal, heat) * np.clip(heat * 2.5, 0, 1)[:, None]

        dt = min(dt, 0.25)
        k = int(self.rng.poisson(v["embers"] * dt * (1 + 6 * self.flare)))
        if k:
            new = np.column_stack((self.random(0.1, 0.9, k) * self.width, self.random(0.1, 0.35, k) * v["height"], np.zeros(k)))
            self.embers = np.concatenate((self.embers, new))[-60:]
        e = self.embers
        e[:, 0] += (v["wind"] * 0.8 + self.rng.normal(0, 0.25, len(e))) * dt
        e[:, 1] += 0.55 * v["speed"] * dt
        e[:, 2] += dt / 1.2
        self.embers = e = e[e[:, 2] < 1.0]
        if len(e):
            colors = np.tile(self.lut(pal, np.array(0.85)), (len(e), 1))
            out = np.maximum(out, self.paint_dots(e[:, 0], e[:, 1], 0.012, colors, 1 - e[:, 2]))
        return out


class Aurora(_Sim):
    """Curtains of light that wave, with thin upright rays. A jump is a surge of brightness."""

    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.own = self.random(0, math.tau, (6, 3))
        self.move = 0.0
        self.drift = 0.0
        self.surge = 0.0

    def render(self, v, choices, pal, el, dt, thrown):
        dt = min(dt, 0.25)
        self.move += v["speed"] * dt
        self.drift += v["wind"] * dt
        if thrown:
            self.surge = 1.0
        self.surge *= math.exp(-dt / 1.2)
        out = np.zeros((self.n, 3))
        count = int(round(v["curtains"]))
        span = self.width + 0.4
        for i in range(count):
            a, b, c = self.own[i]
            u = (self.x - self.drift * (0.7 + 0.15 * i)) % span
            foot = 0.08 + 0.35 * (i / max(1, count)) + 0.1 * np.sin(u * 3.1 + self.move * 1.3 + a) + 0.06 * np.sin(u * 7.3 - self.move * 2 + b)
            up = self.y - foot
            shape = np.where(up >= 0, np.exp(-up / (v["height"] * 0.6)), np.exp(-(up / 0.04) ** 2))
            fold = 0.5 + 0.5 * np.sin(u * math.tau / span * (2 + i) + self.move * (1.1 + 0.3 * i) + c)
            rays = 0.5 + 0.5 * np.sin((self.x + 0.05 * np.sin(self.y * 4 + self.move * 3 + b)) * v["rays"] * 9 + self.move * 2.5 + 2 * np.sin(u * 4 - self.move + a))
            light = shape * (0.25 + 0.75 * fold) * (1 - 0.55 * rays) * (1 + 0.9 * self.surge)
            out += self.lut(pal, 0.2 + 0.8 * np.clip(up / v["height"], 0, 1)) * light[:, None]
        return np.clip(out, 0, 255)


# ---- what the wizard shows -----------------------------------------------------------------------------------

def _type(cls, title, kind, palette, jump, params, warmup=1.0):
    return {"cls": cls, "title": title, "kind": kind, "palette": palette, "jump": jump, "warmup": warmup, "params": params}


TYPES = {
    "snow": _type(Snow, "Snow", "particles", "ice", "a gust of snow", [
        _p("count", "How many flakes", 5, 80, 1, 30), _p("size", "Size", 0.01, 0.08, 0.005, 0.025),
        _p("speed", "Falling speed", 0.03, 0.8, 0.01, 0.16), _p("wind", "Wind (left / right)", -0.8, 0.8, 0.05, 0.05),
        _p("pile", "Drift grows", 0, 1, 0.05, 0.4), _p("melt", "Drift melts", 0, 1, 0.05, 0.2)], 3.0),
    "fireworks": _type(Fireworks, "Fireworks", "particles", "rainbow", "a salvo", [
        _p("rate", "Rockets a second", 0.1, 3, 0.1, 0.8), _p("sparks", "Sparks in a burst", 10, 80, 5, 40),
        _p("power", "Size of a burst", 0.15, 1.2, 0.05, 0.6), _p("gravity", "Gravity", 0, 1.5, 0.05, 0.35),
        _p("size", "Size of a spark", 0.01, 0.06, 0.005, 0.03), _p("trail", "Trail, seconds", 0, 1.2, 0.05, 0.25),
        _extra("rings", "Rings without rockets", 0, 1, 1, 0)], 2.0),
    "meteors": _type(Meteors, "Meteors", "particles", "ice", "a meteor shower", [
        _p("count", "How many", 1, 20, 1, 7), _p("speed", "Speed", 0.1, 2.5, 0.05, 0.7),
        _p("angle", "Direction, turns (0 = down)", 0, 1, 0.025, 0.1), _p("tail", "Tail", 0.05, 1.2, 0.05, 0.45),
        _p("size", "Size", 0.01, 0.08, 0.005, 0.035)], 2.0),
    "fireflies": _type(Fireflies, "Fireflies", "particles", "warm white", "all light up", [
        _p("count", "How many", 3, 60, 1, 30), _p("size", "Size", 0.01, 0.08, 0.005, 0.04),
        _p("speed", "Wandering speed", 0, 0.4, 0.01, 0.08), _p("blink", "Blinks a second", 0.05, 1.5, 0.05, 0.35),
        _p("sync", "Blink together", 0, 1, 0.05, 0.0)]),
    "confetti": _type(Confetti, "Confetti", "particles", "rainbow", "a handful more", [
        _p("count", "Spots", 3, 30, 1, 14), _p("size", "Size", 0.02, 0.2, 0.005, 0.07),
        _p("speed", "Lifetimes a second", 0.05, 1.5, 0.05, 0.2)], 1.0),
    "water": _type(Water, "Rain on water", "simulation", "ocean", "a big splash", [
        _p("rate", "Drops a second", 0.2, 6, 0.1, 1.2), _p("speed", "Speed of the waves", 0.2, 2, 0.05, 0.7),
        _p("calm", "Waves last, seconds", 0.3, 5, 0.1, 1.6), _p("size", "Size of a drop", 0.02, 0.15, 0.005, 0.05),
        _p("contrast", "Contrast", 0.3, 3, 0.1, 1.4), _p("glow", "Calm water glow", 0, 0.5, 0.01, 0.1)], 2.5),
    "lava": _type(Lava, "Lava lamp", "simulation", "lava", "it boils up", [
        _p("count", "Drops", 2, 10, 1, 5), _p("size", "Size", 0.06, 0.3, 0.01, 0.15), _p("speed", "Speed", 0.02, 0.8, 0.02, 0.14),
        _p("soft", "Soft edges", 0, 1, 0.05, 0.35), _p("glow", "Background glow", 0, 1, 0.05, 0.4)]),
    "fire": _type(Fire, "Real fire", "simulation", "fire", "a flare", [
        _p("fuel", "Fuel", 0.3, 1.5, 0.05, 1.0), _p("height", "Height", 0.3, 1.6, 0.05, 0.9), _p("speed", "Speed", 0.2, 2.5, 0.05, 1.0),
        _p("wind", "Wind (left / right)", -1, 1, 0.05, 0.0), _p("embers", "Embers", 0, 8, 0.5, 2)], 2.0),
    "aurora": _type(Aurora, "Aurora", "simulation", "aurora", "a surge of light", [
        _p("curtains", "Curtains", 1, 5, 1, 3), _p("speed", "Speed", 0.05, 2, 0.05, 0.5), _p("wind", "Drift (left / right)", -0.5, 0.5, 0.01, 0.05),
        _p("height", "Height of the light", 0.15, 1.2, 0.05, 0.55), _p("rays", "Rays", 0, 5, 0.25, 2)]),
}
