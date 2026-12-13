"""The sparks that move and react to each other: runners in lanes, points that push each other apart or burst on
meeting, a flock, and a chain reaction over neighbouring LEDs. Used by sparks.Sparks.

The points never leave the layout: a runner goes from the lowest to the highest LED of its lane, a free point that is far
from every LED turns back to the nearest one. All speeds go by real time.
"""
import math

import numpy as np

PHI = 0.6180339887

RUNNERS, APART, COLLIDE, CHAIN, FLOCK = "runners", "pushing apart", "colliding", "chain reaction", "flock"
MOVERS = [RUNNERS, APART, COLLIDE, FLOCK]
ORDERS = MOVERS + [CHAIN]

LOST = 0.06       # a point farther than this from every LED turns back
STRIDE = 0.03     # the longest move of a point in one step: two points must not jump through each other
RING_S = 0.8      # how long the ring of a collision lives
RING_SPEED = 0.35  # heights a second
MAX_RINGS = 8
REST_STEPS = 9    # a LED that has flashed in a chain waits this long before it can flash again
QUIET_S = 1.0     # without a burning front for this long a new chain starts


class Swarm:
    def __init__(self, sim, order: str):
        """sim: the layer itself (positions, neighbours, the random generator)."""
        self.sim, self.order = sim, order
        self.rng = sim.rng
        self.led = np.column_stack((sim.x, sim.y))
        self.glow, self.tone = np.zeros(sim.n), np.zeros(sim.n)
        self.t = 0.0
        self.pos = np.zeros((0, 2))
        self.vel = np.zeros((0, 2))
        self.rings = []  # [x, y, time of birth]
        self.lane_width = None
        self.state = np.zeros(sim.n, int)  # chain: 0 = ready, 1 = burning, then resting
        self.due = self.quiet = 0.0
        self.started = False

    def render(self, v, thrown: bool, dt: float):
        """(level 0..1, place in the palette 0..1) of every LED."""
        self.t += dt
        ring = None
        if self.order == CHAIN:
            now, tone = self._chain(v, thrown, dt)
        else:
            now, tone = self._runners(v, dt) if self.order == RUNNERS else self._free(v, dt)
            if self.order == COLLIDE:
                ring = self._ring_picture(v)
        self.glow *= math.exp(-dt / v["trail"]) if v["trail"] > 0 else 0.0
        newer = now >= self.glow
        self.glow = np.where(newer, now, self.glow)
        self.tone = np.where(newer & (now > 0.01), tone, self.tone)
        if ring is None:
            return self.glow, self.tone
        return np.maximum(self.glow, ring[0]), np.where(ring[0] > self.glow, ring[1], self.tone)

    def _paint(self, was: np.ndarray, size: float):
        """Soft dots along the way of every point since the last frame, so a fast one leaves no holes."""
        step = self.pos - was
        rel = self.led[:, None, :] - was[None, :, :]
        along = np.clip((rel * step).sum(axis=2) / np.maximum((step ** 2).sum(axis=1), 1e-12), 0.0, 1.0)
        away = rel - along[..., None] * step[None]
        return np.exp(-(away ** 2).sum(axis=2) / size ** 2)

    def _brightest(self, a: np.ndarray):
        best = a.argmax(axis=1)
        return a[np.arange(self.sim.n), best], (best * PHI) % 1.0

    # -- runners in lanes -------------------------------------------------------------------------------------
    def _lanes(self, size: float):
        """Upright lanes as wide as a point; only those with LEDs, each with the heights it spans."""
        width = max(2 * size, 0.05)
        if width == self.lane_width:
            return
        self.lane_width = width
        count = max(1, int(round(self.sim.width / width)))
        column = np.minimum((self.sim.x / self.sim.width * count).astype(int), count - 1)
        used, self.lane = np.unique(column, return_inverse=True)
        self.low = np.array([self.sim.y[self.lane == k].min() for k in range(len(used))])
        self.high = np.array([self.sim.y[self.lane == k].max() for k in range(len(used))])
        self.spread = self.rng.permutation(len(used))  # which lane the next runner takes

    def _runners(self, v, dt: float):
        size = v["size"]
        self._lanes(size)
        k = int(round(v["points"]))
        if len(self.pos) != k:  # pos: how far along its way (0..1), own place in the lane order
            old = self.pos[:k, 0]
            fresh = self.rng.random(k - len(old))
            self.pos = np.column_stack((np.concatenate((old, fresh)), np.arange(k)))
        lane = self.spread[np.arange(k) % len(self.spread)]
        low, high = self.low[lane] - 2 * size, self.high[lane] + 2 * size
        own = 0.65 + 0.7 * ((np.arange(k) * PHI) % 1.0)
        was = self.pos[:, 0].copy()
        now = was + v["speed"] * own * dt / (high - low)
        was = np.where(now >= 1.0, 0.0, was)  # round again from the bottom
        now = now % 1.0
        self.pos[:, 0] = now
        y0, y1 = low + was * (high - low), low + now * (high - low)
        y = self.sim.y[:, None]
        away = np.maximum(np.maximum(y0 - y, y - y1), 0.0)
        a = np.exp(-(away / size) ** 2) * (self.lane[:, None] == lane[None, :])
        return self._brightest(a)

    # -- free points ------------------------------------------------------------------------------------------
    def _count(self, k: int, speed: float):
        """Another number of points; the ones that stay are not touched."""
        if len(self.pos) == k:
            return
        new = max(0, k - len(self.pos))
        at = self.led[self.rng.integers(0, self.sim.n, new)]
        angle = self.rng.uniform(0, math.tau, new)
        self.pos = np.concatenate((self.pos[:k], at))
        self.vel = np.concatenate((self.vel[:k], speed * np.column_stack((np.cos(angle), np.sin(angle)))))

    def _free(self, v, dt: float):
        speed, size, k = v["speed"], v["size"], int(round(v["points"]))
        self._count(k, speed)
        was = self.pos.copy()
        steps = max(1, math.ceil(speed * 1.2 * dt / STRIDE))
        h = dt / steps
        for i in range(steps):
            self._move(speed, h)
            if self.order == COLLIDE:
                self._meet(size, self.t - dt + (i + 1) * h)
        return self._brightest(self._paint(was, size))

    def _move(self, speed: float, h: float):
        p, k = self.pos, len(self.pos)
        gap = p[:, None, :] - p[None, :, :]  # gap[i, j] = from j to i
        r = np.hypot(gap[..., 0], gap[..., 1]) + np.eye(k)
        away = gap / np.maximum(r, 1e-9)[..., None]
        if self.order == APART:
            reach = 0.75 * math.sqrt(self.sim.width / k)
            self.vel += (away * (np.maximum(reach - r, 0) / reach)[..., None]).sum(axis=1) * speed * 12 * h
        elif self.order == FLOCK:
            turn = self.t * speed * 3
            aim = np.array([self.sim.width * (0.5 + 0.35 * math.sin(turn)), 0.45 + 0.35 * math.sin(1.5 * turn + 1.0)])
            goal = self.led[np.argmin(((self.led - aim) ** 2).sum(axis=1))]
            close = r < 0.18
            np.fill_diagonal(close, True)
            mean = (close[..., None] * self.vel[None]).sum(axis=1) / close.sum(axis=1)[:, None]
            apart = (away * np.maximum(0.075 - r, 0)[..., None]).sum(axis=1)
            self.vel += h * (speed * 10 * (goal - p) + 1.2 * (mean - self.vel) + speed * 55 * apart)
        else:  # straight on, with a slow drift of the course so the paths do not repeat
            turn = self.rng.normal(0, 0.8 * math.sqrt(h), k)
            c, s = np.cos(turn), np.sin(turn)
            self.vel = np.column_stack((c * self.vel[:, 0] - s * self.vel[:, 1], s * self.vel[:, 0] + c * self.vel[:, 1]))
        now = np.hypot(self.vel[:, 0], self.vel[:, 1])
        still = now < 1e-9
        self.vel[still] = (speed, 0.0)
        now = np.where(still, speed, now)
        want = np.clip(now, 0.4 * speed, 1.15 * speed) if self.order == FLOCK else speed
        self.vel *= (want / now)[:, None]
        self.pos = p + self.vel * h
        self._turn_back(speed)

    def _turn_back(self, speed: float):
        d = self.led[None, :, :] - self.pos[:, None, :]
        d2 = (d ** 2).sum(axis=2)
        near = d2.argmin(axis=1)
        rows = np.arange(len(self.pos))
        lost = d2[rows, near] > LOST ** 2
        if lost.any():
            home = d[rows, near][lost]
            self.vel[lost] = speed * home / np.hypot(home[:, 0], home[:, 1])[:, None]

    def _meet(self, size: float, at: float):
        d = self.pos[:, None, :] - self.pos[None, :, :]
        touch = np.triu(np.hypot(d[..., 0], d[..., 1]) < 2.4 * size, 1)
        self.rings = [r for r in self.rings if at - r[2] < RING_S]
        for i, j in zip(*np.nonzero(touch)):
            mid = (self.pos[i] + self.pos[j]) / 2
            # the same pair stays close for a while: one ring for one meeting
            if len(self.rings) < MAX_RINGS and all(at - t > 0.3 or math.hypot(x - mid[0], y - mid[1]) > 0.15
                                                   for x, y, t in self.rings):
                self.rings.append([float(mid[0]), float(mid[1]), at])

    def _ring_picture(self, v):
        level, tone = np.zeros(self.sim.n), np.zeros(self.sim.n)
        for x, y, born in self.rings:
            age = self.t - born
            if not 0 <= age < RING_S:
                continue
            off = np.abs(np.hypot(self.sim.x - x, self.sim.y - y) - RING_SPEED * age)
            a = np.exp(-(off / (0.8 * v["size"])) ** 2) * (1 - age / RING_S)
            newer = a > level
            level = np.where(newer, a, level)
            tone = np.where(newer, (born * PHI) % 1.0, tone)
        return level, tone

    # -- chain reaction ---------------------------------------------------------------------------------------
    def _light(self, k: int):
        ready = np.flatnonzero(self.state == 0)
        if k > 0 and len(ready):
            who = self.rng.choice(ready, min(k, len(ready)), replace=False)
            self.state[who] = 1
            self.tone[who] = self.rng.random()

    def _spread(self, catch: float):
        near = self.sim.six
        burning = (self.state == 1)[near]  # which of its neighbours every LED sees burning
        self.state = np.where(self.state > 0, self.state + 1, 0)
        self.state[self.state > REST_STEPS] = 0
        caught = np.flatnonzero((self.state == 0) & burning.any(axis=1) & (self.rng.random(self.sim.n) < catch))
        self.state[caught] = 1
        self.tone[caught] = self.tone[near[caught, burning[caught].argmax(axis=1)]]  # a chain keeps its colour

    def _chain(self, v, thrown: bool, dt: float):
        lit = np.zeros(self.sim.n)
        if not self.started:
            self.started = True
            self._light(3)
        if thrown:
            self._light(8)
        self.due += v["pace"] * dt
        for _ in range(int(self.due)):
            self._spread(v["catch"])
            lit[self.state == 1] = 1.0
        self.due %= 1.0
        self._light(int(self.rng.poisson(v["starts"] * dt)))
        self.quiet = 0.0 if (self.state == 1).any() else self.quiet + dt
        if self.quiet >= QUIET_S:  # never stays dead
            self._light(1)
            self.quiet = 0.0
        lit[self.state == 1] = 1.0
        return lit, self.tone.copy()
