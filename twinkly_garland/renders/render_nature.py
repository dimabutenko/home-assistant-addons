"""Soft spark layers after things in nature: python render_nature.py <layout.json> <out dir>.

Rules: every light swells and dies away slowly, each with its own timing; how many there are follows a
smooth wave; nothing happens to the whole tree at once. Every scene repeats after LOOP seconds.
"""
from pathlib import Path

_src = (Path(__file__).parent / "render.py").read_text(encoding="utf-8")
exec(_src.split("def neon_snow")[0])
exec("def draw(" + _src.split("def draw(")[1].split("MS, SECONDS")[0])

DIST = np.hypot(X[:, None] - X[None], Y[:, None] - Y[None])
BASE = np.full((N, 3), [0.025, 0.05, 0.17])
DT, LOOP = 0.07, 20.0


def tide(u, low=0.0, peak=0.6, power=2.0):
    """A smooth swell 0..1 over the loop, the top at `peak` of it: slow rise, quicker ebb."""
    x = u / LOOP
    w = x / peak if x < peak else (1 - x) / (1 - peak)
    return low + (1 - low) * (w * w * (3 - 2 * w)) ** power


class Glows:
    """One soft light per LED: swells for `rise` seconds, dies away over `fall`."""

    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)
        self.now = 0.0
        self.t0, self.rise, self.fall = np.full(N, -99.0), np.ones(N), np.ones(N)
        self.power, self.tint = np.zeros(N), np.zeros((N, 3))

    def shape(self):
        age = self.now - self.t0
        up = np.clip(age / self.rise, 0, 1)
        down = np.clip((age - self.rise) / self.fall, 0, 1)
        return self.power * up * up * (3 - 2 * up) * (1 - down) ** 2 * (age >= 0)

    def birth(self, who, color, rise, fall, power=1.0, delay=0.0):
        """Only the LEDs that are not brighter already."""
        who = np.atleast_1d(who)
        who = who[self.shape()[who] < 0.15]
        n = len(who)
        self.t0[who] = self.now + delay
        self.rise[who] = rise * self.rng.uniform(0.7, 1.4, n)
        self.fall[who] = fall * self.rng.uniform(0.6, 1.6, n)
        self.power[who], self.tint[who] = power, color

    def picture(self, level=None, tint=None):
        level = self.shape() if level is None else level
        tint = self.tint if tint is None else tint
        return BASE + (tint - BASE) * np.clip(level, 0, 1)[:, None]

    def __call__(self, t):
        self.now += DT
        return self.step(self.now % LOOP)


class OneByOne(Glows):
    """Single lights at random places all over the tree; the tide sets how many burn at once: 2 ... 90."""

    def step(self, u):
        want = 2 + 90 * tide(u, power=1.6)
        for i in self.rng.integers(0, N, self.rng.poisson(want * DT / 1.15)):
            warm = want / 92
            self.birth(i, np.array([0.3, 0.8, 1.0]) + (np.array([1.0, 0.75, 0.3]) - [0.3, 0.8, 1.0]) * warm, 0.35, 1.3)
        return self.picture()


class Filling(Glows):
    """Lights stay on one after another until the tree glows, then leave one by one."""

    def step(self, u):
        order, leave = h(0, 51), h(0, 52)
        full = tide(u, peak=0.62, power=1.0)
        level = np.clip((full * 1.15 - (order if u < 0.62 * LOOP else leave)) * 7, 0, 1)
        level *= 0.75 + 0.25 * np.sin(2 * np.pi * (u * (0.25 + 0.3 * h(0, 53)) + h(0, 54)))
        return self.picture(level * 0.9, pal("ff7010 ffb030 ffe8a0", h(0, 55)))


class Dusk(Glows):
    """Stars come out one by one, the bright ones first; they scintillate and set again."""

    def step(self, u):
        night = tide(u, peak=0.6, power=0.8)
        magnitude = h(0, 61)
        seen = np.clip((night * 0.3 - magnitude ** 1.5 * 0.34) * 14, 0, 1) * (magnitude < 0.45)
        air = sum(np.sin(2 * np.pi * (u * f + h(0, 62 + n))) / (n + 1) for n, f in enumerate((0.45, 1.1, 2.3)))
        level = seen * np.clip(1.05 - magnitude + 0.28 * air, 0.1, 1)
        return self.picture(level, pal("9ac0ff ffffff fff0c0 ffb070", h(0, 65)))


class Rain(Glows):
    """A drizzle grows into a downpour and passes: each drop lands, spreads a little and dries."""

    def step(self, u):
        for i in self.rng.integers(0, N, self.rng.poisson(0.15 + 7 * tide(u, power=2))):
            self.birth(i, (0.45, 0.85, 1.0), 0.12, 0.9, self.rng.uniform(0.35, 1.0))
            beside = np.argsort(DIST[i])[1:3]
            self.birth(beside, (0.2, 0.45, 1.0), 0.3, 0.6, 0.45, delay=0.12)
        return self.picture()


class Wind(Glows):
    """Gusts run across the crown; the leaves they reach flutter, each at its own pitch."""

    def step(self, u):
        gust = 0.0
        for start, height, strength in ((1, 0.3, 0.7), (6, 0.65, 0.9), (9.5, 0.45, 1.0), (12, 0.25, 1.0), (16, 0.75, 0.6)):
            front = -0.75 + 0.28 * ((u - start) % LOOP)
            behind = front - (X + 0.12 * np.sin(7 * Y + u))
            body = np.clip(behind / 0.12, 0, 1) * np.exp(-np.maximum(behind, 0) / 0.4)
            gust = gust + strength * body * np.exp(-((Y - height) / 0.3) ** 2)
        flutter = 0.5 + 0.5 * np.sin(2 * np.pi * (u * (1.2 + 1.6 * h(0, 71)) + h(0, 72)))
        level = np.clip(gust * 1.5, 0, 1) * flutter * (h(0, 73) < 0.75)
        return self.picture(level, pal("40ff60 c0ff30 ffd020", h(0, 74)))


class Coals(Glows):
    """Heat of every coal: a breath of air fans it, it cools down slowly; its colour follows the heat."""

    def __init__(self, seed):
        super().__init__(seed)
        self.heat = np.zeros(N)

    def step(self, u):
        air = 0.25 + 0.75 * tide(u, power=1.5)
        for _ in range(self.rng.poisson(air * 0.55)):
            i = int(self.rng.integers(N))
            near = DIST[i] < self.rng.uniform(0.03, 0.09)
            self.t0[near & (self.rng.random(N) < 0.45)] = self.now
        fanned = np.clip(1 - (self.now - self.t0) / 0.9, 0, 1)
        self.heat += fanned * (0.04 + 0.09 * h(0, 81)) - self.heat * (0.012 + 0.02 * h(0, 82))
        self.heat = np.clip(self.heat, 0, 1)
        flicker = 1 + 0.12 * np.sin(2 * np.pi * (u * (2 + 2 * h(0, 83)) + h(0, 84)))
        return self.picture(np.clip(self.heat ** 0.8 * flicker, 0, 1), pal("801000 ff3000 ff9000 ffe080", self.heat))


class Water(Glows):
    """Single drops on still water: a ring runs out, weakens and interferes with the others."""

    def step(self, u):
        wave = np.zeros(N)
        for k, start in enumerate((0.5, 3.2, 5.6, 7.4, 9, 10.3, 11.4, 12.8, 15, 18)):
            age = (u - start) % LOOP
            rnd = np.random.default_rng(k + 90)
            d = np.hypot(X - rnd.uniform(-0.22, 0.22), Y - rnd.uniform(0.15, 0.85))
            x = d - 0.17 * age
            wave += np.cos(x * 48) * np.exp(-(x / 0.07) ** 2) * np.exp(-age / 2.6) * min(1, age / 0.25)
        return self.picture(np.clip(np.abs(wave) * 1.2, 0, 1), pal("00e0c0 80ffff ffffff", np.clip(wave, 0, 1)))


class Sunflower(Glows):
    """Seeds open from the middle along the golden angle, like a flower head, and fade from the middle again."""

    def step(self, u):
        d = np.hypot(X, Y - 0.42)
        angle = np.arctan2(Y - 0.42, X) / (2 * np.pi)
        petal = (angle - d * 8 * PHI) % 1
        order = np.clip(d / 0.6 * 0.8 + 0.2 * petal, 0, 1)
        grown = np.clip((u / LOOP * 2.3 - order) * 6, 0, 1) - np.clip((u / LOOP * 2.3 - 1.15 - order) * 3, 0, 1)
        arm = 0.5 + 0.5 * np.cos(2 * np.pi * (8 * angle + d * 9 - u * 0.15))
        level = grown * (0.15 + 0.85 * arm ** 4)
        return self.picture(level, pal("ffe060 ff9010 ff3060 b040ff", d / 0.55))


class Flock(Glows):
    """A flock of birds as points of light: they keep together, but not too close, and wheel about."""

    def __init__(self, seed):
        super().__init__(seed)
        self.p = np.stack([self.rng.uniform(-0.2, 0.2, 36), self.rng.uniform(0.2, 0.7, 36)], 1)
        self.v = self.rng.uniform(-0.2, 0.2, (36, 2))
        self.glow = np.zeros(N)

    def step(self, u):
        goal = np.array([0.14 * np.sin(2 * np.pi * u / LOOP * 2), 0.42 + 0.24 * np.sin(2 * np.pi * u / LOOP * 3)])
        gap = self.p[:, None] - self.p[None]
        r = np.hypot(gap[..., 0], gap[..., 1]) + np.eye(len(self.p))
        close = r < 0.18
        self.v += DT * (3.0 * (goal - self.p)
                        + 1.2 * ((close[..., None] * self.v[None]).sum(1) / close.sum(1)[:, None] - self.v)
                        + 16 * (gap / r[..., None] * np.maximum(0.075 - r, 0)[..., None]).sum(1))
        speed = np.hypot(*self.v.T)[:, None]
        self.v *= np.clip(speed, 0.12, 0.34) / np.maximum(speed, 1e-6)
        self.p += self.v * DT
        d = np.hypot(X[:, None] - self.p[:, 0], Y[:, None] - self.p[:, 1]).min(1)
        self.glow = np.maximum(self.glow * 0.88, np.exp(-(d / 0.022) ** 2))
        return self.picture(self.glow, pal("ffffff ffd0f0 ff80c0", 1 - self.glow))


EFFECTS = []
for i, (name, cls) in enumerate((("По одному", OneByOne), ("Заполнение", Filling), ("Звёзды в сумерках", Dusk),
                                 ("Дождь", Rain), ("Ветер в листве", Wind), ("Угли на ветру", Coals),
                                 ("Капли на воде", Water), ("Подсолнух", Sunflower), ("Стая", Flock))):
    scene = cls(31 + i)

    def frame(t, s=None, lit=None):
        c = s(t)
        lit.append(int((np.abs(c - BASE).max(1) > 0.25).sum()))
        if len(lit) % 285 == 0:
            print(type(s).__name__, "lit every 2 s:", lit[-285::29])
        return c
    frame.__defaults__ = (scene, [])
    frame.__name__ = cls.__name__.lower()
    EFFECTS.append((name, frame))

_tail = "MS, SECONDS" + _src.split("MS, SECONDS")[1]
exec(_tail.replace("MS, SECONDS = 70, 10", "MS, SECONDS = 70, 20").replace("c = fn(t + 3)", "c = fn(t)")
     .replace("(4 * 250, 3 * 360)", "(3 * 250, 3 * 360)").replace("n % 4 * 250, n // 4 * 360", "n % 3 * 250, n // 3 * 360")
     .replace('tiles[len(tiles) // 3].save("sheet.png")',
              'sheet = Image.new("RGB", (1500, 1080))\n'
              'sheet.paste(tiles[int(5000 / MS)], (0, 0))\nsheet.paste(tiles[int(12000 / MS)], (750, 0))\nsheet.save("sheet.png")'))
