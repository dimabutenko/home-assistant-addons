"""Random variants of an effect. Three levels:

- tweak: the settings of every layer near their present values, the colours turned to close hues;
- remix: the settings widely, the choices of the layers (what the sparks do, ...), mixing, tree mapping, palettes;
- new: all of that and the layers themselves: a calm, dimmer base on every LED and a bright, lively top in other colours.

Locks: "colors", "speed" and the ids of layers; a locked part is returned as it is. Sensor bindings are kept at every level
(a layer with one keeps its pattern). Only settings that act under the chosen behaviour are changed.

More candidates are made than asked for. Each is played for a few seconds on a thinned copy of the garland; those nearly
black, glaring, flashing, nearly still or with a top that cannot be told from the base are dropped, and the most
different of the rest are returned. The same request with the same seed gives the same result.
"""
import colorsys
import copy
import random

import numpy as np

from . import device, layered, palettes
from .layered import TYPES

LEVELS = ("tweak", "remix", "new")
CANDIDATES = 3    # per variant asked for, in one round
ROUNDS = 3        # more rounds if too few candidates pass
SIM_LEDS = 150    # candidates are played on about this many LEDs of the garland
SIM_FPS, SIM_SECONDS = 5, 4.0  # the frames are what costs; fewer LEDs hardly save time
BRIGHT_ENOUGH = 0.5  # the brightest LEDs (2 %) of a clip, on average: below this it is nearly black or dull

# settings that say how fast something moves or changes; the speed lock holds them, and they are drawn from calm ranges
RATES = ("speed", "inner", "rate", "drift", "blink", "wind", "gravity", "starts", "pace", "gusts", "breaths", "drops")
TIMES = ("cycle", "rise", "fall", "fade", "swing")  # the same, but as durations: short is fast
CALM_BASES = ("wave", "plasma", "clouds", "breathe", "ripple", "ocean", "aurora", "lava")
LIVELY_TOPS = ("twinkle", "glitter", "fireflies", "meteors", "confetti", "snow", "balls", "fireworks")


def _acts(param: dict, params: dict) -> bool:
    """Whether a setting (or a choice) does anything with these params of its layer."""
    show = param.get("show")
    if show and not any(all(params.get(k) in allowed for k, allowed in cond.items()) for cond in show):
        return False
    return not (param.get("key") == "angle" and params.get("around", 0) > 0.5)


def _bound(item: dict) -> set:
    """The slots a sensor drives or pushes."""
    return set(item["bind"]) | {b["push"] for b in item["bind"].values() if b.get("push")}


def _has_sensor(lid: str, bound: set) -> bool:
    return any(slot.partition(".")[0] == lid for slot in bound)


# ---- colours ------------------------------------------------------------------------------------------------

def _hex(h: float, s: float, v: float) -> str:
    return "#" + "".join(f"{round(c * 255):02x}" for c in colorsys.hsv_to_rgb(h % 1.0, s, v))


def _turned(spec, turn: float) -> list:
    """The colours of a palette (a name or own colours), every hue turned by `turn` of the colour wheel."""
    if isinstance(spec, list):
        colours = [tuple(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)) for c in spec]
    else:
        lut = palettes.get(spec).lut
        colours = [tuple(c / 255 for c in lut[round(k * 255 / 5)]) for k in range(6)]
    out = []
    for rgb in colours:
        h, s, v = colorsys.rgb_to_hsv(*rgb)
        out.append(_hex(h + turn, s, v))
    return out


def _harmony(rng, hue: float, n: int, spread: float) -> list:
    """n bright colours from `hue` over `spread` of the colour wheel."""
    return [_hex(hue + spread * k / max(1, n - 1), rng.uniform(0.8, 1.0), 1.0) for k in range(n)]


def _top_colours(rng, hue: float) -> list:
    colours = _harmony(rng, hue + 0.5 + rng.uniform(-0.12, 0.12), rng.choice((2, 3)), rng.uniform(0.05, 0.2))
    return colours + ["#ffffff"] if rng.random() < 0.35 else colours


def _recolour(item: dict, rng, level: str, locks: set) -> None:
    if "colors" in locks:
        return
    layers, pals = item["layers"], item["colors"]["palettes"]
    free = [(n, ly) for n, ly in enumerate(layers) if ly["id"] not in locks]
    held = any(ly["id"] in locks and ly["palette"] is None for ly in layers)  # a locked layer shows the effect colours
    if level == "tweak":
        turn = rng.uniform(-0.07, 0.07)
        if not held:
            item["colors"]["palettes"] = [_turned(p, turn) for p in pals]
        for _n, ly in free:
            if ly["palette"] is not None:
                ly["palette"] = _turned(ly["palette"], turn)
        return
    hue = rng.random()
    if not held:
        if level == "remix" and rng.random() < 0.5:
            names = palettes.theme_names()
            item["colors"]["palettes"] = [rng.choice(names) for _ in pals]
        else:
            item["colors"]["palettes"] = [_harmony(rng, hue + 0.33 * k, 3, rng.uniform(0.1, 0.25)) for k in range(len(pals))]
    for n, ly in free:
        if level == "new":
            ly["palette"] = _top_colours(rng, hue) if n else (_harmony(rng, hue, 3, 0.15) if held else None)
        elif ly["palette"] is not None or held:
            ly["palette"] = _top_colours(rng, hue) if n else _harmony(rng, hue, 3, 0.15)


# ---- settings -----------------------------------------------------------------------------------------------

def _snap(p: dict, x: float) -> float:
    lo, hi = p["min"], p["max"]
    return round(min(hi, max(lo, lo + round((x - lo) / p["step"]) * p["step"])), 4)


def _draw(rng, p: dict, now: float, level: str) -> float:
    lo, hi, key = p["min"], p["max"], p["key"]
    span = hi - lo
    if level == "tweak":
        x = now + rng.gauss(0, 0.08 * span)
        if key in RATES:  # near, but never faster than the calm range or than it already is
            top = max(abs(now), lo + 0.4 * span if lo >= 0 else 0.4 * hi)
            x = max(-top, min(top, x))
    elif key in RATES:
        x = rng.uniform(0.08, 0.4) * hi * rng.choice((-1, 1)) if lo < 0 else lo + rng.uniform(0, 0.4) * span
    elif key in TIMES:
        x = lo + rng.uniform(0.06, 0.6) * span
    else:
        x = rng.uniform(lo + 0.1 * span, hi - 0.2 * span)
    return _snap(p, x)


def _choose(rng, ly: dict, level: str, locks: set, bound: set) -> None:
    """New choices of a layer, unless a setting with a sensor would stop acting."""
    spec = TYPES[ly["type"]]
    before = dict(ly["params"])
    for key, c in spec["choices"].items():
        if key == "tint" and "colors" in locks:
            continue
        if _acts(c, ly["params"]) and (level == "new" or rng.random() < 0.5):
            ly["params"][key] = rng.choice(c["options"])
    if any(f"{ly['id']}.{p['key']}" in bound and _acts(p, before) and not _acts(p, ly["params"]) for p in spec["params"]):
        ly["params"] = before


def _settings(rng, ly: dict, level: str, locks: set, bound: set) -> None:
    if level != "tweak":
        _choose(rng, ly, level, locks, bound)
    for p in TYPES[ly["type"]]["params"]:
        key = p["key"]
        if p is layered.SHIFT or p.get("extra") or f"{ly['id']}.{key}" in bound or not _acts(p, ly["params"]):
            continue
        if "speed" in locks and key in RATES + TIMES:
            continue
        ly["params"][key] = _draw(rng, p, ly["params"][key], level)


def _mix_layers(rng, item: dict, locks: set, bound: set, tree: bool) -> None:
    """How the layers are mixed and, on a tree, how they lie on it."""
    layers = item["layers"]
    for n, ly in enumerate(layers):
        lid = ly["id"]
        if lid in locks:
            continue
        if tree:
            ly["mapping"] = rng.choice(device.MAPPINGS)
        if n:
            ly["blend"] = rng.choice(("over", "over", "screen", "add", "max"))
            if f"{lid}.opacity" not in bound:
                ly["opacity"] = round(rng.uniform(0.7, 1.0), 2)
        elif len(layers) > 1 and f"{lid}.base" not in bound:
            ly["base"] = round(rng.uniform(0.22, 0.42), 2)


# ---- new layers ---------------------------------------------------------------------------------------------

def _new_layer(rng, lid: str, top: bool, old: dict | None, locks: set) -> dict:
    kind = ("sparks" if rng.random() < 0.65 else rng.choice(LIVELY_TOPS)) if top else rng.choice(CALM_BASES)
    ly = layered.default_layer(kind, lid)
    ly["blend"] = "over" if top else "normal"
    if old is None:
        return ly
    if "colors" in locks:
        ly["palette"] = copy.deepcopy(old["palette"])
    if "speed" in locks:  # what has the same name keeps its speed
        ly["params"].update({k: v for k, v in old["params"].items() if k in RATES + TIMES and k in ly["params"]})
    return ly


def _rebuild(rng, item: dict, locks: set, bound: set) -> None:
    """Other patterns for the layers that are not locked and have no sensor: the first is the base, the others are tops.
    An effect of one layer gets the second one."""
    layers = item["layers"]
    fixed = [ly["id"] in locks or _has_sensor(ly["id"], bound) for ly in layers]
    spare = next(f"l{k}" for k in range(1, 10) if f"l{k}" not in {ly["id"] for ly in layers})
    out = [ly if keep else _new_layer(rng, ly["id"], n > 0, ly, locks) for n, (ly, keep) in enumerate(zip(layers, fixed))]
    if len(layers) == 1:
        if not fixed[0] or layers[0]["type"] in CALM_BASES:
            out.append(_new_layer(rng, spare, True, None, locks))
        else:
            out.insert(0, _new_layer(rng, spare, False, None, locks))
    item["layers"] = out


def _candidate(rng, item: dict, level: str, locks: set, tree: bool) -> dict:
    v = copy.deepcopy(item)
    bound = _bound(v)
    if level == "new":
        _rebuild(rng, v, locks, bound)
    _recolour(v, rng, level, locks)
    for ly in v["layers"]:
        if ly["id"] not in locks:
            _settings(rng, ly, level, locks, bound)
    if level != "tweak":
        _mix_layers(rng, v, locks, bound, tree)
    return layered.clean(v)


# ---- selection ----------------------------------------------------------------------------------------------

def _thinned(layout: list) -> list:
    """Every k-th LED, with what the layout knows about its LEDs."""
    keep = range(0, len(layout), max(1, round(len(layout) / SIM_LEDS)))
    out = device.Layout(layout[i] for i in keep)
    out.box = getattr(layout, "box", None)
    shade, back = getattr(layout, "shade", None), getattr(layout, "back", None)
    out.shade = None if shade is None else [shade[i] for i in keep]
    if back is not None:
        far = set(back)
        out.back = [j for j, i in enumerate(keep) if i in far]
    return out


def _play(item: dict, layout: list) -> np.ndarray:
    """(frames, LEDs, 3) of an effect with its sensors in the middle: no Home Assistant, a fixed start."""
    scene = layered.LayeredScene(item, layout, source=lambda i: (None, None), history=lambda i: [], seed=1)
    warmup = max(TYPES[ly["type"]]["warmup"] for ly in scene.item["layers"])
    skip = int(warmup * SIM_FPS)
    frames = [scene.frame(scene.t0 + k / SIM_FPS) for k in range(skip + int(SIM_SECONDS * SIM_FPS))][skip:]
    return np.frombuffer(b"".join(frames), dtype=np.uint8).reshape(len(frames), -1, 3).astype(np.float32)


def faults(frames: np.ndarray, base: np.ndarray | None = None) -> list:
    """Why a clip is not worth showing; `base` is the same clip of the first layer alone."""
    lum = frames.max(axis=2) / 255
    out = []
    if np.percentile(lum, 98, axis=1).mean() < BRIGHT_ENOUGH:
        out.append("black")
    if frames.mean() / 255 > 0.6:
        out.append("glaring")
    if np.abs(np.diff(lum.mean(axis=1))).max(initial=0) > 0.2:
        out.append("flashing")
    if np.abs(np.diff(frames, axis=0)).mean() < 0.4:
        out.append("still")
    if base is not None and (np.abs(frames - base).max(axis=2) > 90).mean() < 0.02:
        out.append("hidden top")
    return out


def _features(frames: np.ndarray) -> np.ndarray:
    """What makes two clips look different: hues, brightness, how much is lit, moves and varies over the garland."""
    rgb = frames / 255
    hi, lo = rgb.max(axis=2), rgb.min(axis=2)
    chroma = hi - lo
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = (np.arctan2(np.sqrt(3) * (g - b), 2 * r - g - b) / (2 * np.pi)) % 1.0
    hist = np.histogram(hue, bins=8, range=(0, 1), weights=chroma)[0]
    hist = hist / max(float(hist.sum()), 1e-9)
    motion = np.abs(np.diff(frames, axis=0)).mean() / 255
    return np.concatenate([hist * 2, [hi.mean(), (hi > 0.3).mean(), min(1.0, motion * 8), hi.std(axis=1).mean() * 2]])


def _spread(features: list, n: int) -> list:
    """Indices of n clips that differ the most from each other (farthest point first)."""
    chosen = [0]
    while len(chosen) < min(n, len(features)):
        rest = [i for i in range(len(features)) if i not in chosen]
        chosen.append(max(rest, key=lambda i: min(float(np.linalg.norm(features[i] - features[j])) for j in chosen)))
    return chosen


def _wall() -> list:
    """The layout for a request without a garland."""
    return device.Layout({"x": (c / 9 - 0.5) * 0.8, "y": r / 14, "z": 0} for r in range(15) for c in range(10))


def variations(item: dict, n: int = 6, level: str = "remix", locks=(), seed: int | None = None, layout: list | None = None) -> list:
    """n variants of an effect; "more like this" is the same call with a variant as the item."""
    item = layered.clean(item)
    if level not in LEVELS:
        raise ValueError(f"unknown level {level!r}")
    locks = set(locks)
    unknown = locks - {"colors", "speed"} - {ly["id"] for ly in item["layers"]}
    if unknown:
        raise ValueError(f"unknown lock {sorted(unknown)[0]!r}")
    rng = random.Random(seed)
    sim = _thinned(layout or _wall())
    tree = sim.back is not None
    good, bad = [], []
    for _ in range(ROUNDS):
        for _k in range(CANDIDATES * n):
            v = _candidate(rng, item, level, locks, tree)
            frames = _play(v, sim)
            found = faults(frames)
            if not found and len(v["layers"]) > 1:  # the base alone is played only for a clip that is good otherwise
                found = faults(frames, _play({**v, "layers": v["layers"][:1]}, sim))
            if found:
                bad.append((("flashing" in found, "black" in found, len(found), len(bad)), v))
            else:
                good.append((v, _features(frames)))
        if len(good) >= n:
            break
    out = [good[i][0] for i in _spread([f for _v, f in good], n)] if good else []
    # what is locked may make every candidate fail: then the least bad ones fill the set
    return out + [v for _rank, v in sorted(bad, key=lambda b: b[0])[:n - len(out)]]
