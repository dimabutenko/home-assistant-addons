"""The sparks after things in nature: gusts of wind in leaves, coals that a breath of air fans, drops on still water and
a sunflower that opens along the golden angle. Used by sparks.Sparks.

When a gust, a breath or a drop comes is drawn from the scene seed; all speeds go by real time.
"""
import math

import numpy as np

PHI = 0.6180339887

WIND, COALS, DROPS, SUNFLOWER = "wind in leaves", "coals", "drops on water", "sunflower"
ORDERS = [WIND, COALS, DROPS, SUNFLOWER]
TIMED = [WIND, COALS, DROPS]  # made of events; a jump of a sensor causes one more
_RATE = {WIND: "gusts", COALS: "breaths", DROPS: "drops"}

MAX_EVENTS = 40    # gusts or drops at once
RING_PACE = 0.6    # how fast a ring runs, as a share of the speed setting
FAN_S = 0.9        # how long a breath of air feeds a coal


def _clip(x):
    return np.clip(x, 0.0, 1.0)


class Nature:
    def __init__(self, sim, order: str):
        """sim: the layer itself (positions, the random generator, each LED's own numbers)."""
        self.sim, self.order = sim, order
        self.rng = sim.rng
        self.t = 0.0
        self.due = self.next = 1.0  # the first event at once
        self.events = []  # gusts: [front, height, strength]; drops: [x, y, age, strength]
        self.started = False
        if order == COALS:
            self.heat = 0.7 * sim.own[4] ** 3  # some are warm already
            self.fanned = np.full(sim.n, -1e9)  # when a breath last reached the LED
        if order == SUNFLOWER:
            dx, dy = sim.x - sim.width / 2, sim.y - 0.42
            self.d = np.hypot(dx, dy)
            self.far = self.d / max(float(self.d.max()), 1e-9)  # 0 in the middle, 1 at the farthest LED
            self.angle = np.arctan2(dy, dx) / math.tau
            petal = (self.angle - self.d * 8 * PHI) % 1.0
            self.order_of_opening = _clip(0.8 * self.far + 0.2 * petal)
            self.spin = 0.0

    def render(self, v, thrown: bool, dt: float, share: float):
        """(level 0..1, place in the palette 0..1) of every LED. `share`: how much of the set rate there is now."""
        self.t += dt
        if self.order == SUNFLOWER:
            return self._sunflower(v, dt)
        self.due += v[_RATE[self.order]] * share * dt
        count = 0
        while self.due >= self.next:
            self.due -= self.next
            self.next = self.rng.uniform(0.5, 1.5)
            count += 1
        if self.order == WIND:
            out = self._wind(v, count, thrown, dt)
        elif self.order == COALS:
            out = self._coals(v, count, thrown, dt)
        else:
            out = self._drops(v, count, thrown, dt)
        self.started = True
        return out

    # -- wind in leaves ---------------------------------------------------------------------------------------
    def _wind(self, v, count: int, thrown: bool, dt: float):
        s = self.sim
        tail = max(v["speed"] * v["fade"] * 0.6, 0.05)
        for _ in range(count):
            front = -0.2 if self.started else 0.5 * s.width  # the first gust is half way over already
            self.events.append([front, self.rng.uniform(0.2, 0.8), v["force"] * self.rng.uniform(0.7, 1.0)])
        if thrown:
            self.events.append([0.0, self.rng.uniform(0.3, 0.7), 1.5 * v["force"]])
        gust = np.zeros(s.n)
        across = s.x + 0.12 * np.sin(7 * s.y + self.t)  # a ragged front
        for g in self.events:
            g[0] += v["speed"] * dt
            behind = g[0] - across
            body = _clip(behind / 0.12) * np.exp(-np.maximum(behind, 0) / tail)
            gust += g[2] * body * np.exp(-((s.y - g[1]) / 0.3) ** 2)
        self.events = [g for g in self.events if g[0] < s.width + 0.2 + 4 * tail][-MAX_EVENTS:]
        flutter = 0.5 + 0.5 * np.sin(math.tau * (self.t * (1.2 + 1.6 * s.own[1]) + s.own[2]))
        return _clip(1.5 * gust) * flutter * (s.own[5] < 0.75), s.own[3]

    # -- coals in the wind ------------------------------------------------------------------------------------
    def _coals(self, v, count: int, thrown: bool, dt: float):
        s = self.sim
        if thrown:
            count += max(6, s.n // 30)
        for _ in range(count):
            i = int(self.rng.integers(s.n))
            near = np.hypot(s.x - s.x[i], s.y - s.y[i]) < self.rng.uniform(0.03, 0.09)
            self.fanned[near & (self.rng.random(s.n) < 0.45)] = self.t
        air = _clip(1 - (self.t - self.fanned) / FAN_S)
        self.heat += dt * air * (0.6 + 1.3 * s.own[6]) * v["force"]
        self.heat *= np.exp(-dt * (0.7 + 0.6 * s.own[7]) / (1.7 * v["fade"]))
        self.heat = _clip(self.heat)
        return self.heat ** 0.8, self.heat

    # -- drops on still water ---------------------------------------------------------------------------------
    def _drop(self, strength: float, age: float = 0.0):
        i = int(self.rng.integers(self.sim.n))
        self.events.append([float(self.sim.x[i]), float(self.sim.y[i]), age, strength])

    def _drops(self, v, count: int, thrown: bool, dt: float):
        s = self.sim
        for d in self.events:
            d[2] += dt
        for _ in range(count):
            self._drop(v["force"] * self.rng.uniform(0.6, 1.0), 0.0 if self.started else 0.4)
        if thrown:
            self._drop(1.8 * v["force"])
        self.events = [d for d in self.events if d[2] < 3.5 * v["fade"]][-MAX_EVENTS:]
        wave = np.zeros(s.n)
        for x, y, age, strength in self.events:
            off = np.hypot(s.x - x, s.y - y) - RING_PACE * v["speed"] * age
            wave += (strength * math.exp(-age / v["fade"]) * min(1.0, age / 0.25)
                     * np.cos(48 * off) * np.exp(-(off / 0.07) ** 2))
        return _clip(1.6 * np.abs(wave)), 0.3 + 0.7 * _clip(wave)

    # -- sunflower --------------------------------------------------------------------------------------------
    def _sunflower(self, v, dt: float):
        self.spin += 0.5 * v["speed"] * dt
        # the layer counts the cycles; starting a bit in, the flower is not an empty picture
        u = (self.sim.turn + 0.2) % 1.0
        front = 2.5 * u - self.order_of_opening
        grown = _clip(6 * front) - _clip(3 * (front - 1.15))  # opens from the middle, then closes from there
        arm = 0.5 + 0.5 * np.cos(math.tau * (8 * self.angle + 9 * self.d - self.spin))
        return grown * (0.15 + 0.85 * arm ** 4), self.far
