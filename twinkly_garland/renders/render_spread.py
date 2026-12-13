"""A sparse chain reaction that jumps all over the tree and grows to a finale:
python render_spread.py <layout.json> <out dir>."""
from pathlib import Path

_src = (Path(__file__).parent / "render.py").read_text(encoding="utf-8")
exec(_src.split("def neon_snow")[0])
exec("def draw(" + _src.split("def draw(")[1].split("MS, SECONDS")[0])

DIST = np.hypot(X[:, None] - X[None], Y[:, None] - Y[None])
BASE = np.full((N, 3), [0.025, 0.05, 0.17])
DT = 0.07
BUILD = 9.0  # seconds of growing
LOOP = 15.0


def heat(v):
    """The colour of a new spark: cool while there are few, warm and then white when there are many."""
    return pal("40b0ff 40ffd0 ffd040 ff6010 fff0d0", np.full(1, v))[0]


class Chain:
    """Every flash lights one more somewhere far away a moment later, sometimes two."""
    keep = 0.78

    def __init__(self, seed, finale):
        self.rng = np.random.default_rng(seed)
        self.finale = finale
        self.level, self.tint = np.zeros(N), np.zeros((N, 3))
        self.start()

    def start(self):
        self.t = 0.0
        self.queue = [(0.3, int(self.rng.integers(N))), (1.0, int(self.rng.integers(N)))]
        self.done = 0

    def light(self, who, color, power=1.0):
        self.level[who] = power
        self.tint[who] = color

    def chain(self, v):
        due = [e for e in self.queue if e[0] <= self.t]
        self.queue = [e for e in self.queue if e[0] > self.t]
        for _, i in due:
            self.light(i, heat(v))
            for _ in range(1 + (self.rng.random() < 0.34)):
                if len(self.queue) < 150:
                    far = np.nonzero(DIST[i] > 0.3)[0]
                    self.queue.append((self.t + self.rng.uniform(0.35, 0.85), int(self.rng.choice(far))))

    def __call__(self, t):
        self.level *= self.keep
        self.t += DT
        if self.t < BUILD:
            self.chain(self.t / BUILD)
        else:
            self.finale(self, self.t - BUILD)
        if self.t >= LOOP:
            self.start()
        return BASE + (self.tint - BASE) * np.clip(self.level, 0, 1)[:, None]


def blast(s, a):
    """Everything at once, then the embers die one by one."""
    if a < 2.4:  # full flash for half a second, then a slow fade of the whole tree
        power = 1.0 if a < 0.5 else (1 - (a - 0.5) / 1.9) ** 2
        lit = power > s.level
        s.light(lit, (1, 0.97, 0.9) if a < 0.8 else (1, 0.75, 0.35), power)
    if 0.8 < a < 4:
        again = s.rng.random(N) < 0.05 * np.exp(-a)
        s.light(again, (1, 0.6, 0.15), 0.8)


def silence(s, a):
    """At the peak everything goes dark; one lonely spark, a second, and the tree answers."""
    if a < DT * 2:
        s.level[:] = 0
        s.one = int(s.rng.integers(N))
    elif 1.4 < a < 1.4 + DT * 1.5:
        s.light(np.nonzero(DIST[s.one] < 0.025)[0], (1, 1, 1))
    elif 2.8 < a:
        wave = np.abs(DIST[s.one] - (a - 2.8) * 0.55) < 0.04
        s.light(wave & (s.rng.random(N) < 0.45), (0.6, 0.85, 1.0))


def rise(s, a):
    """All sparks float up to the top, gather there and fall back as a fountain."""
    if a < DT * 1.5:
        lit = np.nonzero(s.level > 0.2)[0]
        s.p = np.stack([X[lit], Y[lit]], 1)
        more = s.rng.choice(N, 120)
        s.p = np.concatenate([s.p, np.stack([X[more], Y[more]], 1)])
        s.v = None
    if a < 2.6:
        s.p += (np.array([0.0, 0.98]) - s.p) * (0.012 + 0.05 * a / 2.6)
    elif s.v is None:
        angle = s.rng.uniform(0, np.pi, len(s.p))
        s.v = np.stack([np.cos(angle), np.sin(angle)], 1) * s.rng.uniform(0.05, 0.4, len(s.p))[:, None]
    else:
        s.v[:, 1] -= 0.45 * DT
        s.p += s.v * DT
    fade = 1.0 if a < 4 else max(0, 1 - (a - 4) / 1.6)
    d = np.hypot(X[:, None] - s.p[:, 0], Y[:, None] - s.p[:, 1])
    hit = (d.min(1) < 0.014) & (s.rng.random(N) < fade)
    s.light(hit, (1, 0.85, 0.4) if a < 2.6 else (1, 0.55, 0.9), 1.0)


def heartbeat(s, a):
    """The chaos falls into one beat: the same sparks flash together, then scatter."""
    if a < DT * 1.5:
        s.crowd = s.rng.random(N) < 0.3
    for n, at in enumerate((0.3, 1.3, 2.2, 3.0, 3.7)):
        if at <= a < at + DT * 1.5:
            s.light(s.crowd, pal("ff2060 ff8020 ffe040 40ffc0 40a0ff", np.full(1, n / 4))[0])
            s.crowd &= s.rng.random(N) < 0.85
    if a > 3.8:
        s.light(s.rng.random(N) < 0.04 * max(0, 1 - (a - 3.8) / 1.8), (0.4, 0.7, 1.0), 0.8)


def fill(s, a):
    """The sparks stop fading: the tree fills up, then it evaporates grain by grain."""
    if a < DT * 1.5:
        s.solid = s.level > 0.2
    if a < 2.8:
        new = (s.rng.random(N) < 0.012 + 0.02 * a) & ~s.solid
        s.solid |= new
        s.level[s.solid], s.tint[s.solid] = 0.85, (1, 0.7, 0.2)
        s.light(new, (1, 1, 1))
    else:
        s.solid &= s.rng.random(N) > 0.045
        s.level[s.solid], s.tint[s.solid] = 0.85, (1, 0.7, 0.2)
        s.light(s.solid & (s.rng.random(N) < 0.03), (1, 1, 1))


def rewind(s, a):
    """No finale: the reaction dies down the way it grew, and starts over."""
    share = 0.3 * np.exp(-a * 0.85)
    s.light(s.rng.random(N) < share * 0.4, heat(max(0, 1 - a / 5)))


EFFECTS = []
for i, (name, finale) in enumerate((("Взрыв", blast), ("Обрыв и ответ", silence), ("Фонтан", rise),
                                    ("Общий пульс", heartbeat), ("Заполнение", fill), ("Прилив и отлив", rewind))):
    scene = Chain(21 + i, finale)

    def frame(t, s=None, lit=None):
        c = s(t)
        lit.append(int((s.level > 0.35).sum()))
        if len(lit) % 214 == 0:
            print(s.finale.__name__, "lit each second:", lit[-214::14])
        return c
    frame.__defaults__ = (scene, [])
    frame.__name__ = finale.__name__
    EFFECTS.append((name, frame))

_tail = "MS, SECONDS" + _src.split("MS, SECONDS")[1]
exec(_tail.replace("MS, SECONDS = 70, 10", "MS, SECONDS = 70, 15")
     .replace("(4 * 250, 3 * 360)", "(3 * 250, 2 * 360)").replace("n % 4 * 250, n // 4 * 360", "n % 3 * 250, n // 3 * 360")
     .replace('tiles[len(tiles) // 3].save("sheet.png")',
              'sheet = Image.new("RGB", (750, 2880))\nfor j, at in enumerate((2, 6, 8.8, 11)):\n'
              '    sheet.paste(tiles[int(at * 1000 / MS)], (0, 720 * j))\nsheet.resize((500, 1920)).save("sheet.png")'))
