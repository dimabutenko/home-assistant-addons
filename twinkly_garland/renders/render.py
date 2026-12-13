"""Previews of "sparkle" effects: python render.py <layout.json: [[x, y], ...]> <out dir>.

Shared principle: no LED is dark; brightness is heavy-tailed (most dim, few bright); a slow smooth
rhythm runs under a fast random one. Each effect is a function of time returning linear RGB 0..1.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

pts = np.array(json.load(open(sys.argv[1])), float)
OUT = sys.argv[2]
N = len(pts)
mn, mx = pts.min(0), pts.max(0)
X = (pts[:, 0] - (mn[0] + mx[0]) / 2) / (mx[1] - mn[1])  # in tree heights
Y = (pts[:, 1] - mn[1]) / (mx[1] - mn[1])                # 0 bottom, 1 top
I = np.arange(N)
PHI = 0.6180339887


def h(k, salt=0):
    """A repeatable random number 0..1 for every LED and every tick k."""
    v = np.sin(I * 127.1 + np.asarray(k) * 311.7 + salt * 74.7) * 43758.5453
    return v - np.floor(v)


def pal(stops, v):
    cols = np.array([[int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)] for c in stops.split()])
    at = np.linspace(0, 1, len(cols))
    v = np.clip(v, 0, 1)
    return np.stack([np.interp(v, at, cols[:, j]) for j in range(3)], 1)


def mix(a, b, w):
    return a + (b - a) * np.clip(w, 0, 1)[:, None]


def pulse(t, rate, salt, duty=0.35):
    """Smooth flashes, every LED with its own phase."""
    ph = (t * rate + h(0, salt)) % 1
    return np.sin(np.pi * np.minimum(ph / duty, 1)) ** 2


def hiss(t, hz, power, salt, soft=False):
    """Heavy-tailed noise redrawn hz times a second (soft: glides between the draws)."""
    k = int(t * hz)
    a = h(k, salt) ** power
    if not soft:
        return a
    f = t * hz - k
    return a + (h(k + 1, salt) ** power - a) * f * f * (3 - 2 * f)


def neon_snow(t):
    """The original, all the time: neon flashes over white noise r^2 at 7 Hz."""
    c = pal("ff00c8 7a00ff 00e5ff", h(0, 1)) * pulse(t, 0.8, 2)[:, None]
    return mix(c, np.ones((N, 3)), 0.55 * hiss(t, 7, 2.5, 3))


def embers(t):
    """Coals glow by noise^3 and breathe; short yellow-white cracks with an exponential tail."""
    heat = 0.5 + 0.5 * np.sin(2 * np.pi * (0.9 * Y - 0.35 * t) + 5 * np.sin(3 * X + 0.4 * t))
    bed = pal("120000 700800 ff3c00", heat * 0.6 + 0.4 * hiss(t, 4, 2, 4, True)) * (0.2 + 0.8 * h(0, 5) ** 2)[:, None]
    ph = (t * (0.35 + 0.5 * h(0, 6)) + h(0, 7)) % 1
    spark = np.exp(-ph * 14) * (h(0, 8) < 0.55 - 0.35 * Y)
    return mix(bed, pal("ffb000 ffffc0", h(0, 9)), spark * 1.3)


def golden(t):
    """Phase of LED i = i * golden ratio: never repeats, never clumps. Champagne and rose."""
    ph = (I * PHI) % 1
    slow = (0.5 + 0.5 * np.sin(2 * np.pi * (ph + 0.22 * t))) ** 3
    fast = np.maximum(np.sin(2 * np.pi * (ph * 13 + 2.3 * t)), 0) ** 24
    c = pal("ff2a50 ff8a20 ffd060", ph) * (0.07 + 0.6 * slow)[:, None]
    return mix(c, np.full((N, 3), [1.0, 0.95, 0.85]), fast)


def interference(t):
    """Two wave sources; flashes are born only where the waves add up."""
    d1 = np.hypot(X + 0.3, Y - 0.25)
    d2 = np.hypot(X - 0.3, Y - 0.72)
    w = (np.cos(2 * np.pi * (4 * d1 - 0.6 * t)) + np.cos(2 * np.pi * (4 * d2 - 0.6 * t))) / 2
    crest = np.clip(w, 0, 1) ** 1.5
    bed = pal("001060 0070ff 00ffc0", crest) * (0.06 + 0.45 * crest)[:, None]
    spark = (h(int(t * 9), 10) < 0.5 * crest ** 2).astype(float)
    return mix(bed, pal("ff30a0 ffffff ffe000", h(int(t * 9), 11)), spark)


def fireflies(t):
    """They blink at random, gradually fall into step and drift apart again (10 s cycle)."""
    sync = (0.5 - 0.5 * np.cos(2 * np.pi * t / 10)) ** 1.5
    off = (h(0, 12) - 0.5) * (1 - sync) + 0.12 * Y * sync
    flash = (0.5 + 0.5 * np.cos(2 * np.pi * (1.1 * t + off))) ** 10
    bed = pal("002808 0a5a20", h(0, 13)) * (0.25 + 0.5 * hiss(t, 2, 2, 14, True))[:, None]
    return mix(bed, pal("80ff00 e8ff30 ffd000", h(0, 15)), flash)


def rgb_dice(t):
    """Red, green and blue are three independent r^4 noises at 5, 7 and 11 Hz: every mix of them."""
    c = np.stack([hiss(t, hz, 4, s) for hz, s in ((5, 16), (7, 17), (11, 18))], 1)
    return 0.04 + 0.96 * c


def pendulum(t):
    """Flash rate grows with height, so waves form, break into chaos and form again."""
    ph = t * (0.8 + 0.5 * Y) + 0.6 * X
    a = (0.5 + 0.5 * np.cos(2 * np.pi * ph)) ** 6
    c = pal("ff0060 ff9000 00d0ff 6030ff ff0060", (Y * 1.3 + 0.08 * t) % 1)
    bed = c * (0.05 + 0.25 * h(0, 19) ** 2)[:, None]
    return mix(bed, c, a * (0.4 + 0.6 * h(int(t * 8), 20)))


def aurora(t):
    """A slow curtain of nested sines; inside it a fine fast shimmer."""
    s = X * 5 + 1.6 * np.sin(Y * 4 - 0.5 * t) + 0.7 * t
    curtain = (0.5 + 0.5 * np.sin(s)) ** 3
    shimmer = 0.35 + 0.65 * hiss(t, 10, 1.5, 21, True)
    c = pal("00ff70 00c0d0 7020ff ff20a0", Y + 0.15 * np.sin(s * 0.5))
    c = c * (0.05 + 0.9 * curtain * shimmer)[:, None]
    return mix(c, np.ones((N, 3)), (curtain > 0.6) * hiss(t, 6, 12, 22))


def spiral(t):
    """Three arms of a logarithmic spiral turn; dust sparkles in the arms."""
    dx, dy = X, Y - 0.42
    a = np.arctan2(dy, dx) / (2 * np.pi)
    r = np.hypot(dx, dy) + 0.02
    arm = (0.5 + 0.5 * np.cos(2 * np.pi * (3 * a + 1.3 * np.log(r) - 0.3 * t))) ** 3
    bed = pal("200050 9000ff ff5080 ffd080", 1 - r * 1.6) * (0.05 + 0.6 * arm * (0.3 + 0.7 * h(0, 23)))[:, None]
    spark = pulse(t, 1.8, 24, 0.25) * (h(0, 25) < 0.08 + 0.5 * arm)
    return mix(bed, pal("80d0ff ffffff ffc060", h(0, 26)), spark)


def logistic(t):
    """Chaos of x -> r*x*(1-x), r slowly swinging between order (3.5) and chaos (4)."""
    k = int(t * 6)
    r = 3.75 + 0.24 * np.sin(2 * np.pi * t / 9 + 3 * Y)
    x = 0.05 + 0.9 * h(0, 27)
    for _ in range(12 + k % 40):
        x = r * x * (1 - x)
    return pal("000830 0040a0 00b090 f0f000 ff4000 ff0080", x) * (0.04 + 0.96 * x ** 4)[:, None]


def fireworks(t):
    """A ring runs from a random point and leaves behind fast coloured crackle on a dim blue night."""
    c = pal("040a28 102060", h(0, 28)) * (0.5 + 0.5 * hiss(t, 3, 2, 29, True))[:, None]
    for n in range(int(t / 1.3) - 1, int(t / 1.3) + 1):
        rnd = np.random.default_rng(n + 50)
        age = t - n * 1.3
        d = np.hypot(X - rnd.uniform(-0.22, 0.22), Y - rnd.uniform(0.25, 0.8))
        behind = 0.55 * age - d
        glow = np.where(behind > 0, np.exp(-behind * 7), 0) * max(0, 1 - age / 2.4)
        col = pal("ff2020 ffb000 30ff60 20c0ff e040ff", np.full(N, rnd.random()))
        c = mix(c, col, glow * (0.25 + 1.6 * hiss(t, 9, 2, 30)))
        c = mix(c, np.ones((N, 3)), np.exp(-((behind / 0.025) ** 2)) * max(0, 1 - age / 1.5))
    return c


def candy_frost(t):
    """Diagonal red / white stripes move slowly; every LED twinkles on its own inside its stripe."""
    q = (2.2 * Y + 1.4 * X - 0.18 * t) % 1
    w = np.clip((np.sin(2 * np.pi * q) * 3 + 1) / 2, 0, 1)
    c = mix(pal("ff0018", np.zeros(N)), pal("e8f4ff", np.zeros(N)), w)
    level = 0.08 + 0.3 * h(0, 31) ** 2 + 0.7 * pulse(t, 1.3, 32, 0.3)
    c = c * np.clip(level, 0, 1)[:, None]
    return mix(c, pal("00ffd0 ffd000", h(int(t * 7), 33)), (h(int(t * 7), 34) < 0.035).astype(float))


EFFECTS = [("Неоновый снег", neon_snow), ("Угли", embers), ("Золотое сечение", golden),
           ("Интерференция", interference), ("Светлячки", fireflies), ("RGB-кости", rgb_dice),
           ("Маятники", pendulum), ("Северное сияние", aurora), ("Галактика", spiral),
           ("Хаос", logistic), ("Салют", fireworks), ("Карамельный иней", candy_frost)]


def draw(rgb, w, h_, label, font):
    s = 2
    top, m = 34, 14
    k = min((w - 2 * m) / (mx[0] - mn[0]), (h_ - top - m) / (mx[1] - mn[1]))
    px = (w / 2 + (pts[:, 0] - (mn[0] + mx[0]) / 2) * k) * s
    py = (top + (h_ - top - m) / 2 - (pts[:, 1] - (mn[1] + mx[1]) / 2) * k) * s
    disp = (255 * np.clip(rgb, 0, 1) ** (1 / 2.2)).astype(int)  # LEDs are linear, screens are not
    img = Image.new("RGB", (w * s, h_ * s), (6, 8, 12))
    d = ImageDraw.Draw(img)
    r = max(1.6, w / 130) * s
    for x, y, col in zip(px, py, disp):
        d.ellipse([x - r, y - r, x + r, y + r], fill=tuple(int(v) for v in col) if col.max() > 24 else (24, 28, 34))
    small = img.resize((w // 2, h_ // 2), Image.BILINEAR).filter(ImageFilter.GaussianBlur(3))
    glow = np.asarray(small.resize(img.size, Image.BILINEAR), float)
    img = Image.fromarray(np.clip(np.asarray(img, float) + 0.8 * np.clip(glow - 12, 0, 255), 0, 255).astype(np.uint8))
    img = img.resize((w, h_), Image.LANCZOS)
    ImageDraw.Draw(img).text((w / 2, 18), label, font=font, fill=(225, 225, 230), anchor="mm")
    return img


def save(frames, path, ms):
    w, hh = frames[0].size
    sample = Image.new("RGB", (w, hh * 4))
    for j in range(4):
        sample.paste(frames[j * len(frames) // 4 + 3], (0, hh * j))
    p = sample.quantize(255)
    q = [f.quantize(palette=p, dither=Image.Dither.NONE) for f in frames]
    q[0].save(path, save_all=True, append_images=q[1:], duration=ms, loop=0, optimize=True)


MS, SECONDS = 70, 10
times = [i * MS / 1000 for i in range(int(SECONDS * 1000 / MS))]
big_font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 18)
small_font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 15)
tiles = [Image.new("RGB", (4 * 250, 3 * 360)) for _ in times]
for n, (name, fn) in enumerate(EFFECTS):
    label = f"{n + 1}. {name}"
    big = []
    for f, t in enumerate(times):
        c = fn(t + 3)
        big.append(draw(c, 360, 540, label, big_font))
        tiles[f].paste(draw(c, 250, 360, label, small_font), (n % 4 * 250, n // 4 * 360))
    save(big, f"{OUT}/{n + 1:02d}_{fn.__name__}.gif", MS)
    print(label)
save(tiles, f"{OUT}/00_all.gif", MS)
tiles[len(tiles) // 3].save("sheet.png")
