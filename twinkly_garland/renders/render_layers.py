"""Two explicit layers: python render_layers.py <layout.json> <out dir>.

Base: every LED, slow, 30..50 % of the brightness the eye sees. Top: a few LEDs at full brightness, fast.
Uses the helpers, the drawing and the saving of render.py.
"""
from pathlib import Path

_src = (Path(__file__).parent / "render.py").read_text(encoding="utf-8")
exec(_src.split("def neon_snow")[0])
exec("def draw(" + _src.split("def draw(")[1].split("MS, SECONDS")[0])


def base(color, slow):
    """slow 0..1 -> 30..50 % seen brightness (LEDs are linear: seen = linear ** (1 / 2.2))."""
    level = (0.30 + 0.20 * np.clip(slow, 0, 1)) ** 2.2
    return color / np.maximum(color.max(1), 1e-6)[:, None] * level[:, None]


def solid(c):
    return pal(c, np.zeros(N))


def wave(v):
    return 0.5 + 0.5 * np.sin(2 * np.pi * v)


def blink(t, hz, share, salt):
    """`share` of the LEDs is fully on, a new set hz times a second."""
    return (h(int(t * hz), salt) < share).astype(float)


def neon_snow(t):
    b = base(pal("8000ff 2040ff", h(0, 1)), wave(0.25 * t + h(0, 2)))
    return b, pal("ff00c8 ffffff 00e5ff", h(int(t * 7), 3)), blink(t, 7, 0.14, 4)


def embers(t):
    heat = wave(0.9 * Y - 0.35 * t + 0.8 * np.sin(3 * X + 0.4 * t))
    ph = (t * (0.7 + 0.8 * h(0, 6)) + h(0, 7)) % 1
    return base(pal("ff0800 ff3000", heat), heat), pal("ffb000 ffffa0", h(0, 9)), np.exp(-ph * 7) * (h(0, 8) < 0.45)


def golden(t):
    ph = (I * PHI) % 1
    b = base(pal("ff2a50 ff5a10", wave(Y - 0.1 * t)), wave(ph + 0.22 * t))
    return b, solid("fff0c8"), np.maximum(np.sin(2 * np.pi * (ph * 13 + 1.6 * t)), 0) ** 10


def interference(t):
    d1 = np.hypot(X + 0.3, Y - 0.25)
    d2 = np.hypot(X - 0.3, Y - 0.72)
    w = (np.cos(2 * np.pi * (3 * d1 - 0.5 * t)) + np.cos(2 * np.pi * (3 * d2 - 0.5 * t))) / 2
    crest = np.clip(w, 0, 1)
    return base(pal("0030ff 00a0ff", crest), crest), pal("ffffff ffe000", h(int(t * 9), 11)), blink(t, 9, 0.55 * crest ** 2, 10)


def fireflies(t):
    sync = (0.5 - 0.5 * np.cos(2 * np.pi * t / 10)) ** 1.5
    off = (h(0, 12) - 0.5) * (1 - sync) + 0.12 * Y * sync
    b = base(pal("00a040 008060", h(0, 13)), wave(0.2 * t + Y))
    return b, pal("c0ff00 ffe000", h(0, 15)), wave(1.1 * t + off + 0.25) ** 10 * (h(0, 16) < 0.5)


def rgb_dice(t):
    b = base(solid("a0a0c0"), wave(0.3 * t + h(0, 16)))
    k = int(t * 6)
    return b, pal("ff0000 00ff00 0040ff ffff00 ff00ff 00ffff", np.floor(h(k, 17) * 6) / 5), blink(t, 6, 0.22, 18)


def pendulum(t):
    hue = (Y * 1.3 + 0.08 * t) % 1
    stops = "ff0060 ff9000 00d0ff 6030ff ff0060"
    a = wave(t * (0.8 + 0.5 * Y) + 0.6 * X) ** 14
    return base(pal(stops, hue), h(0, 19)), mix(pal(stops, (hue + 0.5) % 1), np.ones((N, 3)), np.full(N, 0.35)), a


def aurora(t):
    s = X * 5 + 1.6 * np.sin(Y * 4 - 0.5 * t) + 0.7 * t
    curtain = (0.5 + 0.5 * np.sin(s)) ** 3
    b = base(pal("00ff70 00c0d0 7020ff", Y + 0.15 * np.sin(s * 0.5)), curtain)
    return b, pal("d0fff0 ff80e0", h(int(t * 10), 21)), blink(t, 10, 0.4 * curtain, 22)


def spiral(t):
    a = np.arctan2(Y - 0.42, X) / (2 * np.pi)
    r = np.hypot(X, Y - 0.42) + 0.02
    arm = wave(3 * a + 1.3 * np.log(r) - 0.3 * t) ** 3
    b = base(pal("4000ff a000ff ff3080", 1 - r * 1.6), arm)
    spark = pulse(t, 2.2, 24, 0.3) * (h(0, 25) < 0.05 + 0.5 * arm)
    return b, pal("80e0ff ffffff ffd080", h(0, 26)), spark


def logistic(t):
    k = int(t * 6)
    r = 3.75 + 0.24 * np.sin(2 * np.pi * t / 9 + 3 * Y)
    x = 0.05 + 0.9 * h(0, 27)
    for _ in range(12 + k % 40):
        x = r * x * (1 - x)
    return base(pal("0040c0 00b090", h(0, 28)), wave(0.2 * t + X)), pal("f0f000 ff4000 ff0080", (x - 0.8) / 0.18), (x > 0.84).astype(float)


def fireworks(t):
    b = base(solid("1030a0"), wave(0.3 * t + h(0, 28)))
    col, mask = np.ones((N, 3)), np.zeros(N)
    for n in range(int(t / 1.1) - 1, int(t / 1.1) + 1):
        rnd = np.random.default_rng(n + 50)
        age = t - n * 1.1
        behind = 0.55 * age - np.hypot(X - rnd.uniform(-0.22, 0.22), Y - rnd.uniform(0.25, 0.8))
        share = np.where(behind > 0, np.exp(-behind * 5), 0) * max(0, 1 - age / 2.2)
        lit = (h(int(t * 9), 30 + n % 7) < share).astype(float)
        col = mix(col, pal("ff2020 ffb000 30ff60 20e0ff e040ff", np.full(N, rnd.random())), lit)
        mask = np.maximum(mask, lit)
    return b, col, mask


def candy_frost(t):
    q = (2.2 * Y + 1.4 * X - 0.18 * t) % 1
    w = np.clip((np.sin(2 * np.pi * q) * 3 + 1) / 2, 0, 1)
    b = base(mix(solid("ff0018"), solid("c0d0ff"), w), 0.5 * h(0, 31))
    return b, solid("ffffff"), pulse(t, 1.5, 32, 0.25) * (h(0, 33) < 0.35)


def layered(fn):
    def frame(t):
        b, c, m = fn(t)
        return mix(b, c, m)
    frame.__name__ = fn.__name__
    return frame


EFFECTS = [(n, layered(f)) for n, f in (
    ("Неоновый снег", neon_snow), ("Угли", embers), ("Золотое сечение", golden), ("Интерференция", interference),
    ("Светлячки", fireflies), ("RGB-кости", rgb_dice), ("Маятники", pendulum), ("Северное сияние", aurora),
    ("Галактика", spiral), ("Хаос", logistic), ("Салют", fireworks), ("Карамельный иней", candy_frost))]
exec("MS, SECONDS" + _src.split("MS, SECONDS")[1])
