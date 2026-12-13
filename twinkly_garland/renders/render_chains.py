"""Spark layers that develop over time: python render_chains.py <layout.json> <out dir>."""
from pathlib import Path

_src = (Path(__file__).parent / "render.py").read_text(encoding="utf-8")
exec(_src.split("def neon_snow")[0])
exec("def draw(" + _src.split("def draw(")[1].split("MS, SECONDS")[0])

P = np.stack([X, Y], 1)
DIST = np.hypot(X[:, None] - X[None], Y[:, None] - Y[None])
ORDER = np.argsort(DIST, 1)
BASE = np.full((N, 3), [0.025, 0.05, 0.17])
DT = 0.07


def near(k):
    return ORDER[:, 1:k + 1]


class Scene:
    """level: how strongly each LED is lit (fades by `keep` every frame), tint: its colour."""
    keep = 0.8

    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)
        self.level, self.tint = np.zeros(N), np.zeros((N, 3))
        self.tick, self.wait = 0, 0
        self.start()

    def light(self, who, color=(1.0, 0.8, 0.35), power=1.0):
        self.level[who] = power
        self.tint[who] = color

    def dot(self, at, color=(1.0, 0.8, 0.35), power=1.0, size=0.028):
        a = power * np.exp(-((np.hypot(X - at[0], Y - at[1]) / size) ** 2))
        hit = a > np.maximum(self.level, 0.05)
        self.level[hit], self.tint[hit] = a[hit], color

    def __call__(self, t):
        self.level *= self.keep
        self.step()
        self.tick += 1
        return BASE + (self.tint - BASE) * np.clip(self.level, 0, 1)[:, None]

    def rest(self, frames):
        """A pause in the dark, then from the beginning."""
        self.wait += 1
        if self.wait > frames:
            self.wait = 0
            self.start()


class Avalanche(Scene):
    """One LED lights its neighbours, they light theirs; every LED fires once."""
    keep = 0.93

    def start(self):
        self.done = np.zeros(N, bool)
        self.front = [int(np.argmin(np.hypot(X, Y - 0.35)))]
        self.done[self.front] = True
        self.light(self.front, (1, 1, 1))

    def step(self):
        if not self.front:
            return self.rest(12)
        if self.tick % 5:
            return
        new = []
        for i in self.front:
            for j in near(7)[i]:
                if not self.done[j] and self.rng.random() < 0.5:
                    self.done[j] = True
                    new.append(int(j))
        if not new and self.done.sum() < 12:  # died too early: one of them tries again
            new = [int(near(8)[self.front[0]][self.rng.integers(8)])]
            self.done[new] = True
        self.front = new
        self.light(new)


class Division(Scene):
    """A wandering spark divides again and again: 1, 2, 4, 8 ... until all of them flash."""
    keep = 0.7

    def start(self):
        self.who = [int(self.rng.integers(N))]
        self.age = 0

    def step(self):
        if not self.who:
            return self.rest(14)
        self.age += 1
        if self.tick % 2 == 0:
            self.who = [int(near(5)[i][self.rng.integers(5)]) for i in self.who]
        self.light(self.who)
        if self.age % 20 == 0:
            self.who += [int(near(12)[i][self.rng.integers(12)]) for i in self.who]
        if len(self.who) > 100:
            for i in self.who:
                self.light(ORDER[i][:4], (1, 1, 1))
            self.who = []


class Neutrons(Scene):
    """A flying particle hits a LED, the LED bursts and lets out two more particles."""
    keep = 0.82

    def start(self):
        self.fuel = np.ones(N, bool)
        self.fly = [(np.array([0.0, 0.02]), np.array([0.02, 0.28]))]

    def step(self):
        if not self.fly:
            return self.rest(12)
        new = []
        for pos, vel in self.fly:
            pos = pos + vel * DT
            i = int(np.argmin(np.hypot(X - pos[0], Y - pos[1])))
            if np.hypot(X[i] - pos[0], Y[i] - pos[1]) > 0.07:
                continue
            self.dot(pos, (0.3, 0.9, 1.0), 0.8)
            if self.fuel[i] and self.rng.random() < 0.07 and len(self.fly) < 160:
                self.fuel[ORDER[i][:3]] = False
                self.light(ORDER[i][:5], (1, 1, 0.8))
                for a in self.rng.random(2) * 2 * np.pi:
                    new.append((pos, 0.3 * np.array([np.cos(a), np.sin(a)])))
            else:
                new.append((pos, vel))
        self.fly = new


class Lightning(Scene):
    """A branching discharge creeps from the bottom to the top, then the whole of it strikes."""
    keep = 0.8

    def start(self):
        self.tree = [int(np.argmin(np.hypot(X, Y)))]
        self.hold = 0

    def step(self):
        if self.hold:
            self.hold += 1
            if self.hold in (2, 6, 9):
                self.light(self.tree, (0.85, 0.9, 1.0))
            if self.hold > 34:
                self.start()
            return
        for _ in range(1):
            tips = [(j, i) for i in self.tree[-30:] for j in near(5)[i] if j not in self.tree and Y[j] > Y[i] - 0.01]
            if not tips:
                tips = [(j, i) for i in self.tree for j in near(8)[i] if j not in self.tree and Y[j] > Y[i]]
            if not tips:
                self.hold = 1
                return
            w = np.array([max(Y[j] - Y[i], 0.002) * (Y[j] + 0.05) ** 4 for j, i in tips])
            self.tree.append(int(tips[self.rng.choice(len(tips), p=w / w.sum())][0]))
        self.level[self.tree] = np.maximum(self.level[self.tree], 0.45)
        self.tint[self.tree] = (0.55, 0.5, 1.0)
        self.light(self.tree[-3:], (1, 1, 1))
        if Y[self.tree[-1]] > 0.93:
            self.hold = 1


class Crystal(Scene):
    """A crystal grows from one point, fills the tree, breaks up and pours down."""
    keep = 0.75

    def start(self):
        self.ice = np.zeros(N, bool)
        self.ice[np.argmin(np.hypot(X, Y - 0.6))] = True
        self.fall = None

    def step(self):
        if self.fall is None:
            edge = np.nonzero(~self.ice & (self.ice[near(6)].sum(1) > 0))[0]
            take = edge[self.rng.random(len(edge)) < 0.07]
            if not len(take) and len(edge):
                take = edge[:1]
            self.ice[take] = True
            self.level[self.ice], self.tint[self.ice] = 0.55 + 0.45 * h(self.tick // 3, 41)[self.ice] ** 8, (0.55, 0.95, 1.0)
            self.light(take, (1, 1, 1))
            if self.ice.mean() > 0.75:
                idx = np.nonzero(self.ice)[0]
                self.fall = [P[idx].copy(), np.zeros(len(idx)), self.rng.uniform(0, 1.2, len(idx))]
        else:
            pos, v, delay = self.fall
            delay -= DT
            v[delay < 0] += 1.1 * DT
            pos[:, 1] -= v * DT
            alive = pos[:, 1] > 0
            if not alive.any():
                return self.rest(8)
            d = np.hypot(X[:, None] - pos[alive, 0], Y[:, None] - pos[alive, 1]).min(1)
            a = np.exp(-((d / 0.018) ** 2))
            hit = a > np.maximum(self.level, 0.1)
            self.level[hit], self.tint[hit] = a[hit], (0.55, 0.95, 1.0)


class Cascade(Scene):
    """A rocket bursts into five, each of the five bursts into seven."""
    keep = 0.78
    COLORS = ((1, 0.9, 0.6), (1, 0.45, 0.05), (1, 0.1, 0.6))

    def start(self):
        self.parts = [[np.array([0.0, 0.0]), np.array([0.0, 0.34]), 2.0, 0]]

    def step(self):
        if not self.parts:
            return self.rest(10)
        new = []
        for pos, vel, fuse, gen in self.parts:
            pos, vel, fuse = pos + vel * DT, vel * 0.985 - [0, 0.04 * DT * gen], fuse - DT
            self.dot(pos, self.COLORS[gen], size=0.034 - 0.005 * gen)
            if fuse > 0:
                new.append([pos, vel, fuse, gen])
            elif gen < 2:
                n = (5, 7)[gen]
                for a in (np.arange(n) + self.rng.random()) * 2 * np.pi / n:
                    speed = (0.2, 0.13)[gen]
                    new.append([pos, speed * np.array([np.cos(a), np.sin(a)]), (1.2, 1.1)[gen], gen + 1])
        self.parts = new


class Sandpile(Scene):
    """Grains drop on the top; a LED with four passes them to its neighbours. Avalanches of any size."""
    keep = 0.9

    def start(self):
        self.grains = np.where(self.rng.random(N) < 0.72, 3, 2)
        self.over = []

    def step(self):
        top = np.nonzero(Y > 0.72)[0]
        if not self.over:
            i = int(self.rng.choice(top))
            self.grains[i] += 1
            self.dot(P[i] + [0, 0.02], (1, 1, 1), 0.9, 0.022)
            self.grains[self.rng.choice(N, 3)] += 1
            self.over = list(np.nonzero(self.grains >= 4)[0])
        if self.over and self.tick % 2 == 0:
            now = np.array(self.over)
            self.grains[now] -= 4
            for i in now:
                np.add.at(self.grains, near(4)[i][self.rng.random(4) < 0.9], 1)
            self.light(now, (1, 0.65, 0.15))
            self.grains[Y < 0.06] = 0
            self.over = list(np.nonzero(self.grains >= 4)[0])


class Snowball(Scene):
    """A ball rolls down round the tree, grows with everything it touches and smashes at the bottom."""
    keep = 0.74

    def start(self):
        self.y, self.size, self.bits = 1.0, 0.012, []

    def step(self):
        if not self.bits and self.y > 0.06:
            self.y -= DT * 0.13
            self.size += DT * 0.014
            x = 0.34 * (1 - self.y) * np.sin(13 * (1 - self.y))
            self.dot((x, self.y), (0.9, 0.97, 1.0), 1.0, self.size)
            a = self.rng.random() * 2 * np.pi
            self.dot((x + 1.4 * self.size * np.cos(a), self.y + 1.4 * self.size * np.sin(a)), (0.4, 0.8, 1.0), 0.8, 0.02)
        elif not self.bits:
            x = 0.34 * (1 - self.y) * np.sin(13 * (1 - self.y))
            self.bits = [[np.array([x, self.y]), np.array([np.cos(a), np.sin(a) * 1.4]) * self.rng.uniform(0.15, 0.6), 1.6]
                         for a in self.rng.uniform(0, np.pi, 60)]
            self.y = 0.0
        else:
            for b in self.bits:
                b[1] = b[1] * 0.98 - [0, 0.5 * DT]
                b[0] = b[0] + b[1] * DT
                b[2] -= DT
                if b[2] > 0:
                    self.dot(b[0], (0.7, 0.9, 1.0), min(1, b[2]), 0.022)
            if all(b[2] <= 0 for b in self.bits):
                self.start()


class Fire(Scene):
    """Lightning sets one LED alight, the fire runs over what has grown back since the last time."""
    keep = 0.72

    def start(self):
        self.fuel = self.rng.random(N) < 0.85
        self.burn = np.zeros(N, int)

    def step(self):
        self.fuel |= (self.rng.random(N) < 0.012) & (self.burn == 0)
        if not self.burn.any() and self.rng.random() < 0.07:
            i = int(self.rng.integers(N))
            self.fuel[ORDER[i][:8]] = True
            self.burn[i] = 1
            self.light(ORDER[i][:3], (1, 1, 1))
        if self.tick % 3 == 0:
            lit = self.burn == 1
            catch = self.fuel & (self.burn == 0) & lit[near(7)].any(1) & (self.rng.random(N) < 0.7)
            self.burn = np.where(self.burn > 0, self.burn + 1, 0)
            self.burn[self.burn > 3] = 0
            self.burn[catch] = 1
            self.fuel[catch] = False
        self.light(self.burn == 1, (1, 0.75, 0.2))
        self.light(self.burn == 2, (1, 0.25, 0.0), 0.85)
        sprout = self.fuel & (self.level < 0.2)
        self.level[sprout], self.tint[sprout] = 0.09, (0.05, 0.7, 0.2)


EFFECTS = []
for i, (name, cls) in enumerate((("Лавина", Avalanche), ("Деление", Division), ("Цепной распад", Neutrons),
                                 ("Молния", Lightning), ("Кристалл", Crystal), ("Каскад салюта", Cascade),
                                 ("Песчаная куча", Sandpile), ("Снежный ком", Snowball), ("Лесной пожар", Fire))):
    scene = cls(i + 3)

    def frame(t, s=scene, lit=[]):
        c = s(t)
        lit.append(int((s.level > 0.35).sum()))
        if len(lit) % 200 == 0:
            print("lit each second:", lit[-200::14])
        return c
    frame.__defaults__ = (scene, [])
    frame.__name__ = cls.__name__.lower()
    EFFECTS.append((name, frame))

_tail = "MS, SECONDS" + _src.split("MS, SECONDS")[1]
exec(_tail.replace("MS, SECONDS = 70, 10", "MS, SECONDS = 70, 14")
     .replace("(4 * 250, 3 * 360)", "(3 * 250, 3 * 360)").replace("n % 4 * 250, n // 4 * 360", "n % 3 * 250, n // 3 * 360"))
