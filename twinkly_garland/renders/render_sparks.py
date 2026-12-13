"""One calm base, nine ways the sparks behave: python render_sparks.py <layout.json> <out dir>."""
from pathlib import Path

_src = (Path(__file__).parent / "render.py").read_text(encoding="utf-8")
exec(_src.split("def neon_snow")[0])
exec("def draw(" + _src.split("def draw(")[1].split("MS, SECONDS")[0])

P = np.stack([X, Y], 1)
DIST = np.hypot(X[:, None] - X[None], Y[:, None] - Y[None])
NEAR = np.argsort(DIST, 1)[:, 1:7]
BASE = np.full((N, 3), [0.03, 0.06, 0.2])
SPARK = np.full((N, 3), [1.0, 0.85, 0.45])
DT = 0.07


def over(mask):
    return BASE + (SPARK - BASE) * np.clip(mask, 0, 1)[:, None]


def white(t):
    """Uniform: every LED has the same chance, clumps and holes happen by themselves."""
    return over((h(int(t * 7), 1) < 0.12).astype(float))


def blue(t):
    """Blue noise: two sparks are never side by side, so they spread evenly."""
    m, free = np.zeros(N), np.ones(N, bool)
    for i in np.argsort(h(int(t * 7), 2)):
        if free[i]:
            m[i] = 1
            free &= DIST[i] > 0.085
    return over(m)


def clumps(t):
    """A smooth noise field makes the chance high in drifting spots: sparks come in flocks."""
    f = np.sin(9 * X + 1.3 * t) + np.sin(8 * Y - 1.7 * t) + np.sin(6 * (X + Y) + 0.9 * t) + np.sin(11 * (Y - X) - 1.1 * t)
    return over((h(int(t * 8), 3) < 0.9 * np.clip((f - 0.8) / 1.8, 0, 1)).astype(float))


glow_power, last = np.zeros(N), [0.0]


def rare_bright(t):
    """Power law: thousands of weak sparks, now and then a very strong one that fades long."""
    global glow_power
    born = np.random.default_rng(int(t / DT)).random(N) < 0.05
    power = np.random.default_rng(int(t / DT) + 7).random(N) ** 5
    glow_power = np.maximum(glow_power * 0.82, born * np.minimum(1, power * 1.6))
    return over(glow_power)


def bell(t):
    """Gaussian: sparks crowd round a height that travels up and down the tree."""
    c = 0.5 + 0.42 * np.sin(1.4 * t)
    return over((h(int(t * 8), 4) < 0.75 * np.exp(-((Y - c) / 0.09) ** 2)).astype(float))


def columns(t):
    """Order: runners go up in lanes, each lane with its own speed."""
    lane = np.floor((X + 0.5) * 14)
    speed = 0.35 + 0.6 * ((lane * PHI) % 1)
    behind = (t * speed + (lane * 0.37) % 1 - Y) % 0.9
    return over(np.exp(-behind * 16))


def dots(pos):
    d = np.hypot(X[:, None] - pos[:, 0], Y[:, None] - pos[:, 1])
    return np.exp(-(d / 0.028) ** 2).max(1)


class Swarm:
    """Moving points. collide=False: they push each other away. True: they fly through and burst on meeting."""

    def __init__(self, n, collide, seed):
        rng = np.random.default_rng(seed)
        self.pos = P[rng.choice(N, n, replace=False)].copy()
        a = rng.random(n) * 2 * np.pi
        self.vel = 0.28 * np.stack([np.cos(a), np.sin(a)], 1)
        self.collide, self.bursts, self.trail = collide, [], np.zeros(N)

    def __call__(self, t):
        d = self.pos[:, None] - self.pos[None]
        r = np.hypot(d[..., 0], d[..., 1]) + np.eye(len(self.pos))
        if not self.collide:
            self.vel += (d / r[..., None] * np.maximum(0.2 - r, 0)[..., None]).sum(1) * 25 * DT
            self.vel *= (0.28 / np.maximum(np.hypot(*self.vel.T), 1e-6))[:, None]
        self.pos += self.vel * DT
        outside = np.min(np.hypot(X[:, None] - self.pos[:, 0], Y[:, None] - self.pos[:, 1]), 0) > 0.06
        home = np.array([0, 0.4]) - self.pos[outside]
        self.vel[outside] = 0.28 * home / np.maximum(np.hypot(*home.T), 1e-6)[:, None]
        burst = np.zeros(N)
        if self.collide:
            for i, j in zip(*np.nonzero(np.triu(r < 0.07, 1))):
                if all(t - b[1] > 0.3 or np.hypot(*(b[0] - self.pos[i])) > 0.15 for b in self.bursts):
                    self.bursts.append(((self.pos[i] + self.pos[j]) / 2, t))
            self.bursts = [b for b in self.bursts if t - b[1] < 0.8]
            for at, t0 in self.bursts:
                ring = np.abs(np.hypot(X - at[0], Y - at[1]) - 0.3 * (t - t0))
                burst = np.maximum(burst, np.exp(-(ring / 0.022) ** 2) * (1 - (t - t0) / 0.8))
        self.trail = np.maximum(self.trail * 0.72, dots(self.pos))
        return over(np.maximum(self.trail, burst))


state = np.zeros(N, int)


def chain(t):
    """Chain reaction: a spark sets its neighbours on fire, then each LED has to rest."""
    global state
    rng = np.random.default_rng(int(t / DT))
    new = np.where(state > 0, state + 1, 0)
    new[new > 9] = 0
    hit = (state == 0) & ((state[NEAR] == 1).sum(1) >= 1) & (rng.random(N) < 0.55)
    new[hit | ((state == 0) & (rng.random(N) < 0.0008))] = 1
    state = new
    return over(np.select([state == 1, state == 2, state == 3], [1.0, 0.6, 0.25], 0.0))


apart = Swarm(14, False, 5)
meet = Swarm(12, True, 8)
EFFECTS = [("Равномерно", white), ("Не слипаются", blue), ("Стайками", clumps), ("Редкие яркие", rare_bright),
           ("Колокол", bell), ("Бегут рядами", columns), ("Расталкиваются", apart), ("Сталкиваются", meet),
           ("Цепная реакция", chain)]
for i, (name, fn) in enumerate(EFFECTS):
    if not hasattr(fn, "__name__"):
        fn.__name__ = ("apart", "meet")[i - 6]
_tail = "MS, SECONDS" + _src.split("MS, SECONDS")[1]
exec(_tail.replace("(4 * 250, 3 * 360)", "(3 * 250, 3 * 360)").replace("n % 4 * 250, n // 4 * 360", "n % 3 * 250, n // 3 * 360"))
