"""What one sensor of an effect does when it jumps: a ring at a random place, a flash, a burst of quick blinks or a
shooting star that falls from above, in the colour of that sensor, the picture brightens, or a slider is pushed (the value jumps
and glides back).

All but the push are painted over the finished picture of layered.py, so the layers do not know about them; a push
is done by layered.py, which owns the sliders.
"""
import numpy as np

from .sims import _Sim

ACTIONS = ("ring", "flash", "brighten", "push", "burst", "comet")
COLOURED = ("ring", "flash", "burst", "comet")  # the actions painted in the colour of the sensor
RING_S = 2.0       # how long a ring lives
RING_SPEED = 0.6   # heights of the lit area per second
RING_WIDTH = 0.05  # half of the line: more than the distance between two LEDs
# a shooting star: every one has its own way; distances in heights of the lit area
STAR_SPEED = (0.5, 1.6)     # a second
STAR_PATH = (0.6, 1.3)      # how far it flies before it burns out
STAR_ANGLE = (10.0, 55.0)   # degrees from straight down
STAR_WIDTH = 0.035          # half of the line
BURST_HZ = 7       # new blinking LEDs a second


class Jumps(_Sim):
    def __init__(self, layout: list, seed=None):
        super().__init__(layout, seed)
        self.rings: list = []   # [x, y, age, colour]
        self.comets: list = []  # [x, y, step x, step y, speed, path, age, colour]
        self.clock = 0.0
        self.sparks = (None, None)  # (number of the blink, how strongly every LED takes part)

    def ring(self, color: np.ndarray) -> None:
        i = int(self.rng.integers(self.n))  # the place of an LED: never beside a tree
        self.rings.append([self.x[i], self.y[i], 0.0, color])

    def flash(self, out: np.ndarray, color: np.ndarray, kick: float) -> None:
        out += (color - out) * 0.7 * kick

    def start(self, action: str, color: np.ndarray) -> None:
        """A ring or a shooting star: it lives on after the jump."""
        if action == "ring":
            self.ring(color)
        else:
            self.shoot(color)

    def shoot(self, color: np.ndarray) -> None:
        """A star from the upper part of the garland, falling to the side that has more room, never the same way twice."""
        high = np.flatnonzero(self.y >= self.y.max() - 0.4 * np.ptp(self.y))
        i = int(self.rng.choice(high))  # the place of an LED: never beside a tree
        angle = np.radians(self.rng.uniform(*STAR_ANGLE))
        side = 1.0 if self.x[i] < self.width / 2 else -1.0
        self.comets.append([self.x[i], self.y[i], side * np.sin(angle), -np.cos(angle), self.rng.uniform(*STAR_SPEED),
                            self.rng.uniform(*STAR_PATH), 0.0, color])

    def burst(self, out: np.ndarray, color: np.ndarray, kick: float) -> None:
        k = int(self.clock * BURST_HZ)
        if self.sparks[0] != k:
            self.sparks = (k, self.rng.random(self.n) ** 2)
        out += (color - out) * (kick * self.sparks[1])[:, None]

    def brighten(self, out: np.ndarray, kick: float) -> None:
        """The lit parts flare up towards white; what is dark stays dark."""
        lit = out.max(axis=1, keepdims=True) / 255
        np.minimum(out * (1 + 0.8 * kick), 255.0, out=out)
        out += (255 - out) * 0.5 * kick * lit

    def paint(self, out: np.ndarray, dt: float, bright: float) -> None:
        for r in self.rings:
            x, y, age, color = r
            d = np.abs(np.hypot(self.x - x, self.y - y) - 0.03 - RING_SPEED * age)
            cover = np.clip(1.5 - d / RING_WIDTH, 0.0, 1.0) * (1.0 - age / RING_S)
            out += (color * bright - out) * cover[:, None]
            r[2] = age + dt
        self.rings = [r for r in self.rings if r[2] < RING_S]
        for c in self.comets:
            x, y, dx, dy, speed, path, age, color = c
            gone = speed * age
            px, py = self.x - x - dx * gone, self.y - y - dy * gone  # seen from the head
            behind, aside = -(px * dx + py * dy), np.abs(px * dy - py * dx)
            tail = 0.06 + 0.15 * speed  # the faster, the longer
            trail = np.where((behind >= 0) & (behind <= gone), np.exp(-np.maximum(behind, 0) / tail), 0.0)
            trail *= np.clip(1.5 - aside / STAR_WIDTH, 0.0, 1.0)
            head = np.clip(1.5 - np.hypot(px, py) / STAR_WIDTH, 0.0, 1.0)
            left = path - gone  # it flares up at once and dies away over the last 40 % of its way
            glow = min(1.0, 0.6 + 2 * age) * min(1.0, max(0.0, left / (0.4 * path)))
            cover = np.maximum(trail, head) * glow
            white = 0.7 * np.exp(-np.hypot(px, py) / 0.06)  # the head is nearly white
            out += ((color + (255 - color) * white[:, None]) * bright - out) * cover[:, None]
            c[6] = age + dt
        self.comets = [c for c in self.comets if c[4] * c[6] < c[5]]
        self.clock += dt
