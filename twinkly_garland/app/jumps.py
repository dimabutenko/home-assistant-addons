"""What one sensor of an effect does when it jumps: a ring at a random place or a flash, in the colour of that sensor.

Painted over the finished picture of layered.py, so the layers do not know about it.
"""
import numpy as np

from .sims import _Sim

ACTIONS = ("ring", "flash")
RING_S = 2.0       # how long a ring lives
RING_SPEED = 0.6   # heights of the lit area per second
RING_WIDTH = 0.05  # half of the line: more than the distance between two LEDs


class Jumps(_Sim):
    def __init__(self, layout: list, seed=None):
        super().__init__(layout, seed)
        self.rings: list = []  # [x, y, age, colour]

    def ring(self, color: np.ndarray) -> None:
        i = int(self.rng.integers(self.n))  # the place of an LED: never beside a tree
        self.rings.append([self.x[i], self.y[i], 0.0, color])

    def flash(self, out: np.ndarray, color: np.ndarray, kick: float) -> None:
        out += (color - out) * 0.7 * kick

    def paint(self, out: np.ndarray, dt: float, bright: float) -> None:
        for r in self.rings:
            x, y, age, color = r
            d = np.abs(np.hypot(self.x - x, self.y - y) - 0.03 - RING_SPEED * age)
            cover = np.clip(1.5 - d / RING_WIDTH, 0.0, 1.0) * (1.0 - age / RING_S)
            out += (color * bright - out) * cover[:, None]
            r[2] = age + dt
        self.rings = [r for r in self.rings if r[2] < RING_S]
