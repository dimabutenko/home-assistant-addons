"""The "readings" layer of the wizard: up to 8 values, usually sensors, each with its own place and colour, shown as
towers, bars, stars or wave sources.

Same face as the layers of sims.py. Besides the sliders, `values["readings"]` is a list of (level 0..1, x 0..1, y 0..1),
one per reading; x and y place the stars and the wave sources, towers and bars are placed by their order.
"""
import numpy as np

from .sims import SOFT, _p, _Sim

LOOKS = ("towers", "bars", "stars", "waves")
MAX_READINGS = 8
ID_PREFIX = "r"

PARAMS = [_p("size", "Size", 0.2, 1, 0.05, 0.6), _p("speed", "Movement", 0, 2, 0.05, 0.5),
          _p("glow", "Empty places glow", 0, 0.3, 0.01, 0.05)]

# the readings of a new layer: different levels, so the picture says what it is before any sensor is picked
DEFAULTS = [{"id": "r1", "level": 0.8, "x": 0.2, "y": 0.7}, {"id": "r2", "level": 0.45, "x": 0.5, "y": 0.3},
            {"id": "r3", "level": 0.65, "x": 0.8, "y": 0.65}]


def _edge(inside: np.ndarray) -> np.ndarray:
    """Coverage 0..1 from the distance inside an edge (negative = outside)."""
    return np.clip(inside / (2 * SOFT) + 0.5, 0.0, 1.0)


class Readings(_Sim):
    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.phase = np.zeros(MAX_READINGS)  # integrated, so a movement that follows a value never jumps

    def render(self, v, choices, pal, el, dt, thrown):
        items = v["readings"][:MAX_READINGS]
        count = len(items)
        level = np.array([it[0] for it in items], dtype=np.float64)
        self.phase[:count] += dt * v["speed"] * (0.3 + level)
        colors = self.lut(pal, 0.35 + 0.65 * np.arange(count) / max(1, count - 1))
        look = choices["look"]
        if look in ("towers", "bars"):
            return self._columns(v, look == "bars", level, colors)
        places = np.array([(it[1] * self.width, it[2]) for it in items], dtype=np.float64)
        d = np.hypot(self.x[:, None] - places[None, :, 0], self.y[:, None] - places[None, :, 1])  # (LEDs, readings)
        return (self._stars if look == "stars" else self._waves)(v, d, level, colors)

    def _columns(self, v, flat: bool, level, colors):
        """Towers: columns from left to right that rise. Bars: rows from the top down that grow to the right."""
        count = len(level)
        across, along = (1.0 - self.y, self.x / self.width) if flat else (self.x / self.width, self.y)
        lane_size = (1.0 if flat else self.width) / count
        lane = np.clip((across * count).astype(int), 0, count - 1)
        off = np.abs(across * count - lane - 0.5) * lane_size
        cover = _edge(v["size"] * lane_size / 2 - off)
        top = 0.06 + 0.94 * level[lane]  # a reading of zero still shows where it is
        fill = _edge((top - along) * (self.width if flat else 1.0))
        flow = 0.78 + 0.22 * np.sin(2 * np.pi * (along * 3 - self.phase[lane]))
        light = fill * flow + (1 - fill) * v["glow"]
        return colors[lane] * (light * cover)[:, None]

    def _stars(self, v, d, level, colors):
        radius = 0.07 + v["size"] * 0.3 * (0.3 + 0.7 * level)  # never smaller than the distance between LEDs
        pulse = 0.8 + 0.2 * np.sin(2 * np.pi * self.phase[:len(level)])
        light = np.exp(-(d / radius) ** 2) * (0.45 + 0.55 * level) * pulse
        light = np.maximum(light, _edge(0.07 - d) * v["glow"])
        best = light.argmax(axis=1)
        return colors[best] * light[np.arange(self.n), best][:, None]

    def _waves(self, v, d, level, colors):
        rings = 1.0 / (0.12 + 0.35 * v["size"])  # per unit of height
        s = (0.5 + 0.5 * np.cos(2 * np.pi * (d * rings - self.phase[:len(level)]))) ** 2
        light = s * np.exp(-d / (0.25 + 0.6 * level)) * (0.45 + 0.55 * level)
        light = np.maximum(light, _edge(0.09 - d) * (0.35 + v["glow"]))  # the source itself is always seen
        return np.minimum(255.0, light @ colors)
