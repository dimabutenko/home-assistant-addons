"""The "readings" layer of the wizard: up to 8 values, usually sensors, each with its own place and colour, shown as
towers, bars, stars or wave sources.

Extra settings, all off at 0: the colour follows the value (the palette is then the scale from weak to strong), weak
readings flicker (towers, bars, stars), stars get small and sharp, falling caps mark the last peak (towers, bars), radio rings leave the top of a
tower (towers).

Same face as the layers of sims.py. Besides the sliders, `values["readings"]` is a list of (level 0..1, x 0..1, y 0..1),
one per reading; x and y place the stars and the wave sources, towers and bars are placed by their order.
"""
import colorsys

import numpy as np

from .sims import SOFT, _extra, _p, _Sim
from .vformula import _noise2

LOOKS = ("towers", "bars", "stars", "waves")
MAX_READINGS = 8
ID_PREFIX = "r"

PARAMS = [_p("size", "Size", 0.2, 1, 0.05, 0.6), _p("speed", "Movement", 0, 2, 0.05, 0.5),
          _p("glow", "Empty places glow", 0, 0.3, 0.01, 0.05),
          _extra("value_colour", "Colour by value (palette: weak to strong)", 0, 1, 1, 0),
          _extra("flicker", "Weak ones flicker (towers, bars, stars)", 0, 1, 0.05, 0),
          _extra("caps", "Falling caps (towers, bars)", 0, 1, 0.05, 0),
          _extra("tips", "Rings over the tops (towers)", 0, 1, 0.05, 0),
          _extra("sharp", "Small sharp stars (stars)", 0, 1, 0.05, 0)]
CAP_FALL = 0.25    # of the length of a column a second
CAP_HALF = 0.025   # half of the thickness of a cap
TIP_RINGS = 7      # rings per unit of height

# the readings of a new layer: different levels, so the picture says what it is before any sensor is picked
DEFAULTS = [{"id": "r1", "level": 0.8, "x": 0.2, "y": 0.7}, {"id": "r2", "level": 0.45, "x": 0.5, "y": 0.3},
            {"id": "r3", "level": 0.65, "x": 0.8, "y": 0.65}]


def _edge(inside: np.ndarray) -> np.ndarray:
    """Coverage 0..1 from the distance inside an edge (negative = outside)."""
    return np.clip(inside / (2 * SOFT) + 0.5, 0.0, 1.0)


def colour_place(index, count: int, level, by_value: float):
    """Where in the palette the colour of a reading is: by its order, or by its value."""
    return level if by_value > 0.5 else 0.35 + 0.65 * index / max(1, count - 1)


class Readings(_Sim):
    def __init__(self, layout, seed=None):
        super().__init__(layout, seed)
        self.phase = np.zeros(MAX_READINGS)  # integrated, so a movement that follows a value never jumps
        self.peak = np.zeros(MAX_READINGS)   # where the falling cap of a column is
        self.clock = 0.0

    def render(self, v, choices, pal, el, dt, thrown):
        items = v["readings"][:MAX_READINGS]
        count = len(items)
        level = np.array([it[0] for it in items], dtype=np.float64)
        self.phase[:count] += dt * v["speed"] * (0.3 + level)
        colors = self.lut(pal, colour_place(np.arange(count), count, level, v["value_colour"]))
        look = choices["look"]
        self.clock += dt
        steady = np.ones(count)
        if v["flicker"] > 0:  # like a bad connection: the weaker, the harder
            noise = np.asarray(_noise2(np.arange(count) * 7.3 + 0.5, np.full(count, self.clock * 6)))
            steady = 1 - v["flicker"] * (1 - level) * noise
        if look in ("towers", "bars"):
            return self._columns(v, look == "bars", level, colors, steady, dt)
        places = np.array([(it[1] * self.width, it[2]) for it in items], dtype=np.float64)
        d = np.hypot(self.x[:, None] - places[None, :, 0], self.y[:, None] - places[None, :, 1])  # (LEDs, readings)
        if look == "stars":
            return self._stars(v, d, level, colors, steady)
        return self._waves(v, d, level, colors)

    def _columns(self, v, flat: bool, level, colors, steady, dt: float):
        """Towers: columns from left to right that rise. Bars: rows from the top down that grow to the right."""
        count = len(level)
        across, along = (1.0 - self.y, self.x / self.width) if flat else (self.x / self.width, self.y)
        lane_size = (1.0 if flat else self.width) / count
        lane = np.clip((across * count).astype(int), 0, count - 1)
        off = np.abs(across * count - lane - 0.5) * lane_size
        cover = _edge(v["size"] * lane_size / 2 - off)
        top = 0.06 + 0.94 * level[lane]  # a reading of zero still shows where it is
        length = self.width if flat else 1.0
        fill = _edge((top - along) * length)
        flow = 0.78 + 0.22 * np.sin(2 * np.pi * (along * 3 - self.phase[lane]))
        light = fill * flow * steady[lane] + (1 - fill) * v["glow"]
        out = colors[lane] * (light * cover)[:, None]
        count = len(level)
        self.peak[:count] = np.maximum(0.06 + 0.94 * level, self.peak[:count] - CAP_FALL * dt)
        if v["caps"] > 0:
            cap = _edge((CAP_HALF - np.abs(along - self.peak[lane])) * length) * cover * v["caps"]
            out += (255 - out) * cap[:, None]
        if v["tips"] > 0 and not flat:
            out = np.minimum(255.0, out + self._tips(v, level, colors, lane, off, along - top[lane]))
        return out

    def _tips(self, v, level, colors, lane, off, above):
        """Arcs that leave the top of every tower in the opposite colour; the stronger the reading, the brighter."""
        d = np.hypot(off, above)
        f = np.mod(d * TIP_RINGS - self.phase[lane], 1.0)
        arc = np.clip(f / 0.25, 0, 1) * np.clip((0.6 - f) / 0.35, 0, 1) * np.clip(1 - d * 3.5, 0, 1)
        opposite = np.array([colorsys.hsv_to_rgb((h + 0.5) % 1.0, s * 0.8, val) for h, s, val in
                             (colorsys.rgb_to_hsv(*c) for c in colors)])
        return opposite[lane] * (np.minimum(1.0, arc * level[lane] * 1.6) * v["tips"] * (above > 0))[:, None]

    def _stars(self, v, d, level, colors, steady):
        radius = 0.07 + v["size"] * 0.3 * (0.3 + 0.7 * level)  # never smaller than the distance between LEDs
        pulse = 0.8 + 0.2 * np.sin(2 * np.pi * self.phase[:len(level)])
        radius = radius * (1 - 0.6 * v["sharp"])
        light = np.exp(-(d / radius) ** 2) * (0.45 + 0.55 * level) * pulse * steady
        light = np.minimum(1.0, light * (1 + v["sharp"]))
        light = np.maximum(light, _edge(0.07 - d) * v["glow"])
        best = light.argmax(axis=1)
        return colors[best] * light[np.arange(self.n), best][:, None]

    def _waves(self, v, d, level, colors):
        rings = 1.0 / (0.12 + 0.35 * v["size"])  # per unit of height
        s = (0.5 + 0.5 * np.cos(2 * np.pi * (d * rings - self.phase[:len(level)]))) ** 2
        light = s * np.exp(-d / (0.25 + 0.6 * level)) * (0.45 + 0.55 * level)
        light = np.maximum(light, _edge(0.09 - d) * (0.35 + v["glow"]))  # the source itself is always seen
        return np.minimum(255.0, light @ colors)
