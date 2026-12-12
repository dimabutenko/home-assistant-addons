"""What one sensor of an effect does when it jumps: a ring at a random place, a flash, a burst of quick blinks or a
shooting star along the wire in the colour of that sensor, the picture brightens, or a slider is pushed (the value jumps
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
COMET_S = 3.5      # how long a shooting star lives
COMET_SPEED = 120  # LEDs a second, in the order of the wire
COMET_TAIL = 16.0  # LEDs over which the tail fades to a third
BURST_HZ = 7       # new blinking LEDs a second


class Jumps(_Sim):
    def __init__(self, layout: list, seed=None):
        super().__init__(layout, seed)
        self.rings: list = []   # [x, y, age, colour]
        self.comets: list = []  # [first LED, age, colour]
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
        else:  # from the first 40 % of the wire, so most of its way is on the garland
            self.comets.append([int(self.rng.integers(max(1, int(self.n * 0.4)))), 0.0, color])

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
            first, age, color = c
            behind = first + COMET_SPEED * age - np.arange(self.n)
            fade = min(1.0, (COMET_S - age) / 0.5)
            cover = np.where(behind >= 0, np.exp(-np.maximum(behind, 0) / COMET_TAIL), 0.0) * fade
            out += (color * bright - out) * cover[:, None]
            c[1] = age + dt
        self.comets = [c for c in self.comets if c[1] < COMET_S]
        self.clock += dt
