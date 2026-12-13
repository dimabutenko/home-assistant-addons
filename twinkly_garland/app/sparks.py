"""The "Sparks" layer: lights put together from independent choices (where they are born, what they do, their rhythm,
strength and number), usually mixed "on top" of a calm layer. Those that move and react to each other are in swarm.py,
the scenes after nature in nature.py.

It has the face of the layers of sims.py. `below` is set by layered.LayeredScene before every frame: the picture of the
layer underneath as it was rendered (before its base brightness), or None.
"""
import math

import numpy as np

from . import nature, swarm
from .sims import _Sim, _p

PHI = 0.6180339887

BORN = ["anywhere", "never side by side", "in flocks", "round a moving height"]
ORDERS = ["sparks", "fill up", "stars at dusk", "rain drops"] + swarm.ORDERS + nature.ORDERS
LIVES, SETS, RANDOM_CLOCKS, GOLDEN_CLOCKS, SYNC_CLOCKS = (
    "swell and die", "new sets", "own clocks: random", "own clocks: golden", "own clocks: falling into step")
RHYTHMS = [LIVES, SETS, RANDOM_CLOCKS, GOLDEN_CLOCKS, SYNC_CLOCKS]
STRENGTHS = ["equal", "spread", "rare bright"]
CROWDS = ["steady", "slow wave"]
TINTS = ["each its own", "by height", "by strength"]

# `show`: a setting is shown when all choices of one of the listed conditions match
_CLOCKS = [RANDOM_CLOCKS, GOLDEN_CLOCKS, SYNC_CLOCKS]
_BORN_AT = ["sparks", "stars at dusk", "rain drops"]
_SPARKS_OR_RAIN = [{"order": ["sparks", "rain drops"]}]
_CROWDED = ["sparks", "rain drops"] + nature.TIMED
_LIVING = [{"order": ["sparks"], "rhythm": [LIVES]}, {"order": ["rain drops"]}]
_MOVERS = [{"order": swarm.MOVERS}]
_CHAIN = [{"order": [swarm.CHAIN]}]
_EVENTS = [{"order": nature.TIMED}]


def _choice(label, options, show=None):
    return {"label": label, "options": options, "default": options[0], **({"show": show} if show else {})}


def _s(key, label, lo, hi, step, default, show):
    return {**_p(key, label, lo, hi, step, default), "show": show}


CHOICES = {
    "order": _choice("What the sparks do", ORDERS),
    "born": _choice("Where sparks are born", BORN, [{"order": _BORN_AT}]),
    "rhythm": _choice("Rhythm", RHYTHMS, [{"order": ["sparks"]}]),
    "strength": _choice("Strength of the sparks", STRENGTHS, _SPARKS_OR_RAIN),
    "crowd": _choice("Number over time", CROWDS, [{"order": _CROWDED}]),
    "tint": _choice("Colour of a spark", TINTS),
}

PARAMS = [
    _s("density", "Share of LEDs lit", 0.01, 0.6, 0.01, 0.12, [{"order": _BORN_AT}]),
    _s("cycle", "Length of the cycle, seconds", 5, 120, 1, 30,
       [{"order": ["fill up", "stars at dusk", nature.SUNFLOWER]}, {"order": _CROWDED, "crowd": ["slow wave"]},
        {"order": ["sparks"], "rhythm": [SYNC_CLOCKS]}]),
    _s("rise", "Time to swell, seconds", 0.05, 5, 0.05, 0.5, _LIVING),
    _s("fall", "Time to die away, seconds", 0.1, 8, 0.1, 1.5, _LIVING),
    _s("uneven", "Own timing of each", 0, 1, 0.05, 0.5, _LIVING),
    _s("rate", "Changes a second", 0.1, 12, 0.1, 1.5, [{"order": ["sparks"], "rhythm": [SETS] + _CLOCKS}]),
    _s("length", "Flash length, share of the beat", 0.05, 1, 0.05, 0.35, [{"order": ["sparks"], "rhythm": _CLOCKS}]),
    {**_s("climb", "Faster higher up", 0, 1, 0.05, 0, [{"order": ["sparks"], "rhythm": _CLOCKS}]), "extra": True},
    _s("twinkle", "Twinkle", 0, 1, 0.05, 0.2, _LIVING + [{"order": ["fill up", "stars at dusk", nature.COALS]}]),
    _s("spread", "A drop spreads to its neighbours", 0, 1, 0.05, 0.5, [{"order": ["rain drops"]}]),
    _s("flock", "Size of a flock", 0.05, 0.5, 0.01, 0.2, [{"order": _BORN_AT, "born": ["in flocks"]}]),
    _s("band", "Width of the band", 0.03, 0.4, 0.01, 0.1, [{"order": _BORN_AT, "born": ["round a moving height"]}]),
    _s("drift", "Speed of the flocks or the band", 0, 2, 0.05, 0.5,
       [{"order": _BORN_AT, "born": ["in flocks", "round a moving height"]}]),
    _s("follow", "Follow the layer below", 0, 1, 0.05, 0, [{"order": _BORN_AT}]),
    _s("points", "Number of points", 1, 60, 1, 14, _MOVERS),
    _s("speed", "Speed", 0.02, 1.2, 0.02, 0.3, [{"order": swarm.MOVERS + [nature.WIND, nature.DROPS, nature.SUNFLOWER]}]),
    _s("size", "Size", 0.01, 0.1, 0.005, 0.03, _MOVERS),
    _s("trail", "Trail, seconds", 0, 2, 0.05, 0.25, [{"order": swarm.ORDERS}]),
    _s("catch", "The chain catches on", 0, 1, 0.05, 0.55, _CHAIN),
    _s("starts", "New chains a second", 0.1, 5, 0.1, 0.8, _CHAIN),
    _s("pace", "Steps of a chain a second", 2, 30, 1, 12, _CHAIN),
    _s("gusts", "Gusts a second", 0.05, 1.5, 0.05, 0.5, [{"order": [nature.WIND]}]),
    _s("breaths", "Breaths of air a second", 0.2, 10, 0.2, 3, [{"order": [nature.COALS]}]),
    _s("drops", "Drops a second", 0.1, 4, 0.1, 0.8, [{"order": [nature.DROPS]}]),
    _s("force", "Strength", 0.1, 1.5, 0.05, 1, _EVENTS),
    _s("fade", "Lasts, seconds", 0.2, 10, 0.1, 2.5, _EVENTS),
]


def _smooth(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def _tide(u: float, peak: float = 0.6) -> float:
    """A smooth swell 0..1 over one cycle u (0..1), the top at `peak`: a slow rise, a quicker ebb."""
    return float(_smooth(u / peak if u < peak else (1 - u) / (1 - peak)))


class Sparks(_Sim):
    def __init__(self, layout: list, seed=None):
        super().__init__(layout, seed)
        n = self.n
        self.t = self.beat = self.turn = self.drifted = 0.0
        self.below = None
        self.started = False
        self.moving = None  # swarm.Swarm of the chosen order, when it is one of those
        self.scene = None   # nature.Nature, the same way
        # one spark per LED: born at t0 (may be in the future), swells for `rise`, dies away over `fall`
        self.t0, self.rise, self.fall = np.full(n, -1e9), np.ones(n), np.ones(n)
        self.power, self.tone = np.zeros(n), np.zeros(n)
        # what each LED is like for good: places in a random order, own speeds and phases
        self.own = self.rng.random((8, n))
        # neighbours: found once, so a frame never compares all LEDs with each other
        d = np.hypot(self.x[:, None] - self.x[None, :], self.y[:, None] - self.y[None, :])
        np.fill_diagonal(d, np.inf)
        reach = 1.7 * float(np.median(d.min(axis=1))) if n > 1 else 0.0
        self.near = [np.flatnonzero(row < reach) for row in d]
        self.six = np.argsort(d, axis=1)[:, :6]  # a chain goes over these
        self.closest = self.six[:, :2]
        self.apart = np.array(self._thin(np.argsort(self.own[0]), np.zeros(n, bool), n), dtype=int)
        self.set_at = -1
        self.climbed = np.zeros(n)  # beats the higher LEDs are ahead by
        self.set_level, self.set_tone = np.zeros(n), np.zeros(n)
        self.set_power = np.zeros(n)

    def _thin(self, order, taken: np.ndarray, k: int) -> list:
        """The first k LEDs of `order` of which no two are neighbours, nor neighbours of `taken`."""
        blocked = taken.copy()
        for i in np.flatnonzero(taken):
            blocked[self.near[i]] = True
        out = []
        for i in order:
            if len(out) >= k:
                break
            if not blocked[i]:
                out.append(int(i))
                blocked[i] = True
                blocked[self.near[i]] = True
        return out

    # -- where and how many -----------------------------------------------------------------------------------
    def _weights(self, v, born: str) -> np.ndarray:
        """How likely a spark is born on each LED; the mean is 1."""
        w = np.ones(self.n)
        x, y, t = self.x, self.y, self.drifted
        if born == "in flocks":
            k = 1.8 / v["flock"]
            f = (np.sin(k * x + 2.6 * t) + np.sin(0.9 * k * y - 3.4 * t) + np.sin(0.65 * k * (x + y) + 1.8 * t)
                 + np.sin(1.2 * k * (y - x) - 2.2 * t))
            w = np.clip((f - 0.8) / 1.8, 0.0, 1.0) + 0.002
        elif born == "round a moving height":
            c = 0.5 + 0.42 * math.sin(2.8 * t)
            w = np.exp(-((y - c) / v["band"]) ** 2) + 0.002
        if v["follow"] > 0 and self.below is not None:
            b = self.below.max(axis=1)
            span = float(b.max() - b.min())
            if span > 8:  # an even layer has no pattern to follow
                b = ((b - b.min()) / span) ** 2
                w = w * (1 - v["follow"] + v["follow"] * b / max(float(b.mean()), 1e-6))
        return w / max(float(w.mean()), 1e-9)

    def _pick(self, k: int, w: np.ndarray, born: str, taken: np.ndarray) -> np.ndarray:
        """Up to k LEDs out of the ones not taken."""
        free = np.flatnonzero(~taken & (w > 0))
        if k <= 0 or not len(free):
            return np.zeros(0, int)
        # a weighted random order (Efraimidis-Spirakis): the first k of it are the weighted choice
        order = free[np.argsort(self.rng.exponential(size=len(free)) / w[free])]
        return np.array(self._thin(order, taken, k), dtype=int) if born == "never side by side" else order[:k]

    def _strength(self, kind: str, k: int) -> np.ndarray:
        r = self.rng.random(k)
        if kind == "spread":
            return 0.25 + 0.75 * r
        if kind == "rare bright":  # a power law: many weak ones, now and then a very strong one
            return 0.12 + 0.88 * np.minimum(1.0, 1.6 * r ** 5)
        return np.ones(k)

    # -- sparks that swell and die ----------------------------------------------------------------------------
    def _alive(self) -> np.ndarray:
        return self.t < self.t0 + self.rise + self.fall

    def _birth(self, who, v, power, tone, delay: float = 0.0):
        k = len(who)
        own = lambda: np.exp(v["uneven"] * self.rng.uniform(-0.7, 0.7, k))  # noqa: E731
        self.t0[who] = self.t + delay
        self.rise[who], self.fall[who] = v["rise"] * own(), v["fall"] * own()
        self.power[who], self.tone[who] = power, tone

    def _spawn(self, k: int, v, choices, w):
        who = self._pick(k, w, choices["born"], self._alive())
        power = self._strength(choices["strength"], len(who))
        tone = self.rng.random(len(who))
        self._birth(who, v, power, tone)
        if choices["order"] != "rain drops" or v["spread"] <= 0 or not len(who):
            return
        beside = self.closest[who]
        wet = beside.ravel()
        dry = ~self._alive()[wet]
        wet, first = np.unique(wet[dry], return_index=True)
        source = np.repeat(np.arange(len(who)), beside.shape[1])[dry][first]
        self._birth(wet, v, power[source] * v["spread"] * 0.8, tone[source], delay=0.12)

    def _shape(self) -> np.ndarray:
        age = self.t - self.t0
        up = _smooth(age / self.rise)
        down = np.clip((age - self.rise) / self.fall, 0.0, 1.0)
        return self.power * up * (1 - down) ** 2 * (age >= 0)

    def _flicker(self, depth: float) -> np.ndarray:
        return 1 - depth * (0.5 + 0.5 * np.sin(math.tau * (self.t * (1.0 + 2.5 * self.own[1]) + self.own[2])))

    # -- one frame --------------------------------------------------------------------------------------------
    def render(self, v, choices, pal, el, dt, thrown):
        dt = min(dt, 0.25)
        order, born, rhythm = choices["order"], choices["born"], choices["rhythm"]
        self.t += dt
        self.turn += dt / v["cycle"]
        self.drifted += v["drift"] * dt
        u = self.turn % 1.0
        w = self._weights(v, born)
        want = v["density"] * self.n
        if choices["crowd"] == "slow wave":
            want *= 0.05 + 0.95 * _tide(u)
        level, tone, power = np.zeros(self.n), self.own[3], np.ones(self.n)

        living = order == "rain drops" or (order == "sparks" and rhythm == LIVES)
        if living:
            life = 1.05 * v["rise"] + 1.1 * v["fall"]  # the mean one; births of want / life a second keep `want` alive
            if not self.started:  # start in the middle of things, not with all of them swelling at once
                self._spawn(int(round(want)), v, choices, w)
                born_now = self.t0 == self.t
                self.t0[born_now] -= self.rng.random(int(born_now.sum())) * (self.rise + self.fall)[born_now]
            else:
                self._spawn(int(self.rng.poisson(want * dt / life)), v, choices, w)
        # a jump: a handful more (a chain starts more chains instead, a scene of nature a gust, a breath or a drop)
        if thrown and order != swarm.CHAIN and order not in nature.TIMED:
            who = self._pick(max(3, int(0.1 * self.n)), w, born, self._alive())
            self._birth(who, v, self._strength(choices["strength"], len(who)), self.rng.random(len(who)))
        self.started = True

        if order not in swarm.ORDERS:
            self.moving = None
        elif self.moving is None or self.moving.order != order:
            self.moving = swarm.Swarm(self, order)
        if order not in nature.ORDERS:
            self.scene = None
        elif self.scene is None or self.scene.order != order:
            self.scene = nature.Nature(self, order)

        place = None  # a scene of nature has its own colouring
        if self.scene:
            share = 0.05 + 0.95 * _tide(u) if choices["crowd"] == "slow wave" else 1.0
            level, place = self.scene.render(v, thrown, dt, share)
            if order == nature.COALS:
                level = level * self._flicker(v["twinkle"])
            power = level
        elif self.moving:
            level, tone = self.moving.render(v, thrown, dt)
            power = level
        elif order == "fill up":
            full = float(_smooth(u / 0.62 if u < 0.62 else (1 - u) / 0.38))
            level = np.clip((full * 1.15 - (self.own[4] if u < 0.62 else self.own[5])) * 7, 0.0, 1.0)
            level = level * self._flicker(v["twinkle"])
        elif order == "stars at dusk":
            # a star's magnitude: 0 = the brightest, which comes out first and sets last
            mag = self.own[0] / np.maximum(v["density"] * w, 1e-9)
            seen = _smooth((_tide(u) * 1.15 - mag) * 6) * (mag < 1)
            power = np.clip(1.05 - 0.9 * np.minimum(mag, 1.0) ** 0.7, 0.0, 1.0)
            level = seen * power * self._flicker(v["twinkle"])
        elif order == "sparks" and rhythm == SETS:
            self.beat += v["rate"] * dt
            if int(self.beat) != self.set_at:
                self.set_at = int(self.beat)
                who = self._pick(int(round(want)), w, born, np.zeros(self.n, bool))
                self.set_level = np.zeros(self.n)
                self.set_level[who] = self._strength(choices["strength"], len(who))
                self.set_tone = self.rng.random(self.n)
            level, tone, power = self.set_level, self.set_tone, self.set_level
        elif order == "sparks" and rhythm != LIVES:
            self.beat += v["rate"] * dt
            if rhythm == GOLDEN_CLOCKS:
                phase = (np.arange(self.n) * PHI) % 1.0
            else:
                phase = self.own[6]
                if rhythm == SYNC_CLOCKS:  # fall into step over a cycle and drift apart again
                    s = (0.5 - 0.5 * math.cos(math.tau * u)) ** 1.5
                    phase = (phase - 0.5) * (1 - s) + 0.12 * self.y * s
            share = min(1.0, want / self.n / v["length"])  # each is lit for `length` of its beat
            if born == "never side by side":
                part = np.zeros(self.n, bool)
                part[self.apart[:int(round(share * self.n))]] = True
            else:
                part = self.own[0] < share * w
            strength = choices["strength"]
            power = (0.25 + 0.75 * self.own[7] if strength == "spread" else
                     0.12 + 0.88 * np.minimum(1.0, 1.6 * self.own[7] ** 5) if strength == "rare bright" else np.ones(self.n))
            climb = v["climb"]
            if climb > 0:  # pendulum waves: all start in line across and drift apart, the higher the faster
                phase = (1 - climb) * phase + climb * 0.6 * self.x
                self.climbed += v["rate"] * dt * climb * 0.6 * np.round(self.y * 12) / 12  # rows, so they fall in line again
            ph = (self.beat + phase + self.climbed) % 1.0
            level = part * power * np.sin(math.pi * np.minimum(ph / v["length"], 1.0)) ** 2

        lives = self._shape()
        if lives.any():
            lives = lives * self._flicker(v["twinkle"] if living else 0.0)
            newer = lives > level
            level = np.where(newer, lives, level)
            tone = np.where(newer, self.tone, tone)
            if place is not None:
                place = np.where(newer, 0.35 + 0.65 * self.tone, place)
            power = np.where(newer, self.power, power)

        tint = choices["tint"]
        if tint == "by height":
            place = self.y
        elif tint == "by strength":
            place = 0.2 + 0.8 * power
        elif place is None:
            place = 0.35 + 0.65 * tone
        return self.lut(pal, place) * np.clip(level, 0.0, 1.0)[:, None]
