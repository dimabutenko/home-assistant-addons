"""Mixing of the layers of a wizard effect: blend modes and masks."""
import math

import numpy as np

BLENDS = ("normal", "add", "screen", "multiply", "max", "over")
MASKS = ("none", "x", "y", "radial")


def _smooth(a: float, b: float, x: float) -> float:
    if a == b:
        return 1.0 if x >= a else 0.0
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mask_values(layout: list, mask: dict) -> list:
    kind = mask.get("type", "none")
    if kind == "none":
        return [1.0] * len(layout)
    xs = [p["x"] for p in layout]
    ys = [p["y"] for p in layout]
    x0, x1, y0, y1 = getattr(layout, "box", None) or (min(xs), max(xs), min(ys), max(ys))
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    dmax = math.hypot(x1 - cx, y1 - cy) or 1.0
    out = []
    for p in layout:
        if kind == "x":
            u = (p["x"] - x0) / ((x1 - x0) or 1.0)
        elif kind == "y":
            u = (p["y"] - y0) / ((y1 - y0) or 1.0)
        else:
            u = math.hypot(p["x"] - cx, p["y"] - cy) / dmax
        m = _smooth(mask["from"], mask["to"], u)
        out.append(1.0 - m if mask.get("invert") else m)
    return out


def blend_np(mode: str, b, s):
    """Whole frames as float arrays of 0..255, `b` below and `s` on top."""
    if mode == "add":
        return np.minimum(255.0, b + s)
    if mode == "screen":
        return 255 - (255 - b) * (255 - s) / 255
    if mode == "multiply":
        return b * s / 255
    if mode == "max":
        return np.maximum(b, s)
    if mode == "over":  # a lit LED of the top layer replaces the one below by as much as it is lit, a dark one leaves it
        return b * (1 - s.max(axis=-1, keepdims=True) / 255) + s
    return s


def even(src, level: float, fill):
    """Every LED at the same brightness, `level` 0..1 as the eye sees it (LEDs are linear: seen ^ 2.2). The hue stays;
    a dark LED fades into the colour `fill`, so none is left out."""
    col = src + np.asarray(fill, dtype=np.float64) * np.clip(1 - src.max(axis=1) / 24, 0, 1)[:, None]
    top = col.max(axis=1, keepdims=True)
    return col * (np.where(top > 0, 255.0 / np.maximum(top, 1e-9), 0.0) * level ** 2.2)
