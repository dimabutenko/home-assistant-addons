"""Layered live effects, set up in the wizard: 1-4 layers (a pattern or particles) mixed with the blends and
masks of compose.py, with sensors on any slider, on the colours and on events.

A pattern is a ready formula of the formula engine (formula.py). Balls are the particle engine of particles.py; the other particles and
the simulations are in sims.py, the sparks in sparks.py. A new kind of layer is one more entry of sims.TYPES and one more class with `render`.

The item the wizard works with:
    {name, brightness, event: none|flash|ring|throw,
     colors: {mode: fixed|blend|steps, palettes: [name or ["#rrggbb", ...]], at: [0..1, ...]},
     layers: [{id, type, params{}, palette: null (the colours of the effect)|name|[...], blend, opacity, base, mask{},
              mapping: plane|apex|cone|wrap (how this layer lies on a tree, device.MAPPINGS)}],
     bind: {slot: {sensor{entity, attribute, min, max, smooth, kick, auto, ...}, from, to,
                   jump: ring|flash|brighten|push (what this sensor does when it jumps, jumps.py), color: "#rrggbb" of it,
                   push: slot of the slider it pushes, push_to: the value the slider jumps to before it glides back}}}
A slot is "brightness", "<layer>.opacity", "<layer>.<param>", "colors", "event" or
"jump1".."jump8" (a sensor only for a jump: it drives nothing). A slider takes one sensor: its own or one that pushes it.
DATA_DIR/wizard.json keeps every binding with its own sensor settings (app/sensors.py).
"""
import colorsys
import base64
import copy
import hashlib
import json
import logging
import math
import os
import re
import shutil
import threading
import time
import zlib
from collections import OrderedDict
from pathlib import Path

import numpy as np

from . import compose, device, formula, hadata, jumps, palettes, particles, ready, sensors, sims, sparks, timing
from .live import MAX_SLEW, InputTracker
from .sims import _extra

log = logging.getLogger("twinkly.layered")

SCHEMA = 1
MAX_LAYERS = 4
ID_RE = re.compile(r"^[a-z0-9]{1,8}$")
HEX_RE = re.compile(r"^#[0-9a-f]{6}$")
COLOR_MODES = ("fixed", "blend", "steps")
EVENTS = ("none", "flash", "ring", "throw", "brighten", "burst", "comet")
ADDON, USER = "addon", "user"  # where a saved effect comes from ("origin" in wizard.json)
CENTRE_DONE = "default:centre"  # in `seeded` of wizard.json once migrate_centre has run
BALLS_DONE = "default:balls"  # the same for migrate_balls
BALL_EFFECTS = ("Billiard balls", "Falling balls")  # came with the particle page of 0.23.0, not as a kind of layer
JUMP_SLOTS = tuple(f"jump{n}" for n in range(1, 9))
SHAPES = ("any", "wall", "tree")  # the garlands a `random` round may give the effect to
def _p(key, label, lo, hi, step, default):
    return {"key": key, "label": label, "min": lo, "max": hi, "step": step, "default": default}


# every pattern layer can turn the hues of its colours; not a variable of the pattern code (LayeredScene turns the palette)
SHIFT = _p("shift", "Colour shift, turns", 0, 1, 0.01, 0)


# the sets of colours once round a tree (mapping "wrapped"), without a seam; the direction slider is not used then
AROUND = _extra("around", "Times round the tree (0: by direction)", 0, 6, 1, 0)

_HEAD = "px = (u - 0.5) * w / h\npy = v - 0.5\n"

# `move` is the running total of the speed, so a speed that follows a sensor never jumps.
# `tick` is the time since the previous frame in 1/12 s, so a trail (prev) does not depend on the frame rate.
PATTERNS = {
    "stripes": {"title": "Stripes", "palette": "rainbow", "params": [
        _p("count", "Stripes", 0.5, 10, 0.5, 3), _p("angle", "Angle, turns", 0, 1, 0.025, 0.125),
        _p("speed", "Speed", -2, 2, 0.05, 0.3), _p("sharp", "Sharp edges", 0, 1, 0.05, 0.5)],
        "code": _HEAD + """q = rotx(px, py, angle) * count - move
band = smoothstep(0.5 * sharp, 1 - 0.5 * sharp, 0.5 + 0.5 * cos(tau * q))
palette("theme", 0.35 + 0.65 * fract(floor(q + 0.5) * 0.381)) * band"""},
    "rings": {"title": "Rings", "palette": "neon", "params": [
        _p("count", "Rings", 0.5, 8, 0.5, 3), _p("speed", "Speed (minus: inwards)", -2, 2, 0.05, 0.4),
        _p("width", "Width", 0.15, 1, 0.05, 0.6), _p("centre", "Centre height", 0, 1, 0.05, 0.5)],
        "code": _HEAD + """q = dist(px, py, 0, centre - 0.5) * count - move
ring = smoothstep(width, width * 0.3, abs(fract(q) - 0.5) * 2)
palette("theme", 0.35 + 0.65 * fract(floor(q) * 0.381)) * ring"""},
    "spiral": {"title": "Spiral", "palette": "aurora", "params": [
        _p("arms", "Arms", 1, 8, 1, 3), _p("twist", "Twist", -3, 3, 0.1, 1.0),
        _p("speed", "Speed", -2, 2, 0.05, 0.3), _p("width", "Width", 0.15, 1, 0.05, 0.7),
        _extra("per_arm", "Own colour per arm", 0, 1, 1, 0)],
        "code": _HEAD + """d = dist(px, py, 0, 0)
q = atan2(py, px) / tau * floor(arms + 0.5) + d * twist * 2 - move
arm = smoothstep(width, width * 0.3, abs(fract(q) - 0.5) * 2)
own = cpalette("theme", floor(q) / floor(arms + 0.5))
plain = palette("theme", 0.35 + 0.65 * sat(d * 1.4))
(own if per_arm > 0.5 else plain) * arm"""},
    "flame": {"title": "Flame", "palette": "fire", "params": [
        _p("speed", "Speed", 0.1, 3, 0.05, 0.8), _p("height", "Height", 0.2, 1.6, 0.05, 0.95),
        _p("contrast", "Contrast", 1, 3, 0.1, 1.9), _p("detail", "Tongues", 2, 10, 0.5, 5)],
        "code": """px = u * w / h * detail
q = 0.65 * noise(px, v * detail * 0.6 - move * 3) + 0.35 * noise(px * 2.1 + 7, v * detail * 1.3 - move * 5)
heat = (q - (1 - max(1 - v / height, 0)) * 0.85) * contrast + (1 - v / height) * 0.25
palette("theme", heat) * sat(heat * 4)"""},
    "twinkle": {"title": "Twinkle", "palette": "starlight", "params": [
        _p("density", "How many lights", 0.05, 1, 0.05, 0.45), _p("speed", "Speed", 0.05, 3, 0.05, 0.6),
        _p("glow", "Background glow", 0, 0.4, 0.01, 0.04)],
        "code": """cyc = move * (0.6 + hash(i, 2)) + hash(i, 1)
k = floor(cyc)
lit = step(1 - density, hash(i, k + 3))
b = sin(pi * fract(cyc))
palette("theme", 0.35 + 0.65 * hash(i, k + 7)) * sat(b * b * lit + glow)"""},
    "noise": {"title": "Noise", "palette": "starlight", "params": [
        _p("speed", "Changes a second", 0.2, 12, 0.1, 5), _p("power", "Rarer bright ones", 1, 6, 0.5, 2.5),
        _p("soft", "Glide between changes", 0, 1, 0.05, 0.3), _p("dim", "Never darker than", 0, 0.5, 0.01, 0.04),
        _extra("three", "Red, green and blue apart", 0, 1, 1, 0)],
        "code": """k = floor(move)
glide = smoothstep(0, 1, fract(move)) * soft
na = mix(hash(i, k) ** power, hash(i, k + 1) ** power, glide)
k2 = floor(move * 1.4)
g2 = smoothstep(0, 1, fract(move * 1.4)) * soft
nb = mix(hash(i + 1013, k2) ** power, hash(i + 1013, k2 + 1) ** power, g2)
k3 = floor(move * 2.2)
g3 = smoothstep(0, 1, fract(move * 2.2)) * soft
nc = mix(hash(i + 2027, k3) ** power, hash(i + 2027, k3 + 1) ** power, g3)
apart = rgb(dim + (1 - dim) * na, dim + (1 - dim) * nb, dim + (1 - dim) * nc)
apart if three > 0.5 else palette("theme", na) * (dim + (1 - dim) * na)"""},
    "logistic": {"title": "Logistic map", "palette": "rainbow", "params": [
        _p("speed", "Changes a second", 0.2, 12, 0.1, 6), _p("swing", "Order to chaos and back, seconds", 3, 60, 1, 9),
        _p("bands", "Difference from bottom to top", 0, 1, 0.05, 0.5)],
        "code": """rate = 3.75 + 0.24 * sin(tau * (now / swing) + 6 * bands * v)
q = 0.05 + 0.9 * hash(i, floor(move))
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
q = rate * q * (1 - q)
palette("theme", q) * (0.04 + 0.96 * q ** 4)"""},
    "wave": {"title": "Colour wave", "palette": "rainbow", "params": [
        _p("scale", "Colours across", 0.2, 3, 0.1, 0.7), _p("angle", "Direction, turns", 0, 1, 0.025, 0),
        _p("speed", "Speed", -1, 1, 0.01, 0.1), AROUND],
        "code": _HEAD + """q = u * floor(around + 0.5) + py * scale if around > 0.5 else rotx(px, py, angle) * scale
cpalette("theme", q - move)"""},
    "plasma": {"title": "Plasma", "palette": "rainbow", "params": [
        _p("scale", "Scale", 1, 6, 0.5, 3), _p("speed", "Speed", -1, 1, 0.01, 0.1)],
        "code": _HEAD + """s = sin(tau * (px * scale * 0.5 + move)) + sin(tau * (py * scale * 0.7 + move))
s = s + sin(tau * ((px + py) * scale * 0.35 + 2 * move)) + sin(tau * (dist(px, py, 0, 0) * scale * 0.6 - move))
q = 0.5 + s / 8
cpalette("theme", q) * (0.3 + 0.7 * q)"""},
    "clouds": {"title": "Drifting clouds", "palette": "sunset", "params": [
        _p("scale", "Scale", 0.3, 4, 0.1, 1.2), _p("speed", "Speed", -1, 1, 0.01, 0.15),
        _p("contrast", "Contrast", 0.5, 4, 0.1, 2.2)],
        "code": _HEAD + """q = 0.65 * noise(px * scale * 2 + move, py * scale * 2 + move * 0.3)
q = q + 0.35 * noise(px * scale * 4 + move * 0.7 + 5, py * scale * 4 - move * 0.4)
q = sat((q - 0.5) * contrast + 0.5)
palette("theme", q) * (0.25 + 0.75 * q)"""},
    "ocean": {"title": "Ocean waves", "palette": "ocean", "params": [
        _p("level", "Water level", 0.2, 0.9, 0.05, 0.55), _p("amp", "Wave height", 0.02, 0.3, 0.01, 0.1),
        _p("speed", "Speed", -1, 1, 0.01, 0.15)],
        "code": _HEAD + """surf = level + amp * sin(tau * (1.3 * px - move)) + amp * 0.5 * sin(tau * (2.7 * px + 2 * move + 0.3))
d = surf - v
deep = 1 - min(d * 2.2, 1)
water = palette("theme", 0.15 + 0.7 * deep) * (0.4 + 0.6 * deep)
mix(water, palette("theme", 1), step(d, 0.05)) * step(0, d)"""},
    "ripple": {"title": "Ripples", "palette": "neon", "params": [
        _p("rings", "Rings", 1, 8, 0.5, 3), _p("speed", "Speed (minus: inwards)", -1, 1, 0.01, 0.1),
        _p("cx", "Centre, across", 0, 1, 0.05, 0.5), _p("cy", "Centre height", 0, 1, 0.05, 0.5),
        _extra("sources", "Wave sources", 1, 2, 1, 1)],
        "code": _HEAD + """s = 0.5 + 0.5 * sin(tau * (dist(px, py, (cx - 0.5) * w / h, cy - 0.5) * rings - move))
other = 0.5 + 0.5 * sin(tau * (dist(px, py, (0.5 - cx) * w / h, 0.5 - cy) * rings - move))
s = max(s + other - 1, 0) if sources > 1.5 else s
palette("theme", s) * s * s"""},
    "candy": {"title": "Candy stripes", "palette": "candy", "params": [
        _p("count", "Stripes", 2, 16, 1, 6), _p("angle", "Direction, turns", 0, 1, 0.025, 0.125),
        _p("speed", "Speed", -1, 1, 0.01, 0.1), _extra("wave", "Wavy stripes", 0, 1, 0.05, 0),
        _extra("colours", "Colours in turn", 2, 3, 1, 2), AROUND],
        "code": _HEAD + """three = step(2.5, colours)
flat = u * floor(around + 0.5) * (1 + 0.5 * three) + py * count * 0.5 if around > 0.5 else rotx(px, py, angle) * count * 0.5
along = py if around > 0.5 else roty(u - 0.5, py, angle)
c = flat + wave * sin(tau * (along * 2 + now * 0.08)) + move
s = fract(c)
band = smoothstep(0.42, 0.5, s) - smoothstep(0.92, 1, s)
k = floor(c * 2) - 3 * floor(floor(c * 2) / 3)
c0 = palette("theme", 0)
c1 = palette("theme", 0.5)
c2 = palette("theme", 1)
here = c0 if k < 0.5 else (c1 if k < 1.5 else c2)
after = c1 if k < 0.5 else (c2 if k < 1.5 else c0)
mix(here, after, smoothstep(0.84, 1, fract(c * 2))) if three > 0.5 else mix(c0, c2, band)"""},
    "pinwheel": {"title": "Pinwheel", "palette": "rainbow", "params": [
        _p("arms", "Arms", 1, 8, 1, 3), _p("speed", "Speed", -1, 1, 0.01, 0.1),
        _p("cx", "Centre, across", 0, 1, 0.05, 0.5), _p("cy", "Centre height", 0, 1, 0.05, 0.5)],
        "code": _HEAD + """qx = (cx - 0.5) * w / h
qy = cy - 0.5
turn = floor(arms + 0.5) * atan2(py - qy, px - qx) / tau + move
cpalette("theme", turn) * (0.45 + 0.55 * sin(tau * (turn + dist(px, py, qx, qy))))"""},
    "stars": {"title": "Slow stars", "palette": "starlight", "params": [
        _p("density", "How many stars", 0.05, 0.8, 0.05, 0.25), _p("speed", "Pulses a second", 0.02, 1, 0.01, 0.15)],
        "code": """cyc = move * (0.7 + 0.6 * hash(i, 22)) + hash(i, 21)
lit = step(1 - density, hash(i, 23))
s = 0.5 + 0.5 * sin(tau * cyc)
palette("theme", hash(i, 24)) * (s * s * s * lit)"""},
    "glitter": {"title": "Glitter", "palette": "neon", "params": [
        _p("density", "How many sparkle", 0.1, 1, 0.05, 0.6), _p("speed", "Flashes a second", 0.05, 2, 0.05, 0.3)],
        "code": """s = sin(pi * min(fract(move + hash(i, 41)) / 0.35, 1))
lit = step(1 - density, hash(i, 42))
cpalette("theme", hash(i, 43)) * (s * s * lit)"""},
    "breathe": {"title": "Breathing colours", "palette": "sunset", "params": [
        _p("spread", "Delay across", 0, 2, 0.1, 0.5), _p("speed", "Breaths a second", 0.02, 1, 0.01, 0.1)],
        "code": _HEAD + """ph = move - px * spread * 0.25
tone = 0.5 + 0.5 * sin(tau * ph)
glow = 0.5 + 0.5 * sin(tau * (ph - 0.2))
palette("theme", tone) * (0.25 + 0.75 * glow)"""},
    "storm": {"title": "Thunderstorm", "palette": "storm", "params": [
        _p("speed", "Flashes a second", 0.05, 2, 0.05, 0.3), _p("fade", "Flash fades, seconds", 0.05, 1.5, 0.05, 0.4)],
        "code": _HEAD + """q1 = move / 3
q2 = move / 3 + 0.37
q3 = move / 3 + 0.71
s1 = fract(q1) - hash(floor(q1), 31) * 0.6
s2 = fract(q2) - hash(floor(q2), 32) * 0.6
s3 = fract(q3) - hash(floor(q3), 33) * 0.6
d1 = px - (hash(floor(q1), 34) - 0.5) * w / h
d2 = px - (hash(floor(q2), 35) - 0.5) * w / h
d3 = px - (hash(floor(q3), 36) - 0.5) * w / h
tail = 3 / (speed * fade)
f1 = step(0, s1) * exp(-max(s1, 0) * tail) * (0.35 + 0.65 * exp(-d1 * d1 * 1.5))
f2 = step(0, s2) * exp(-max(s2, 0) * tail) * (0.35 + 0.65 * exp(-d2 * d2 * 1.5))
f3 = step(0, s3) * exp(-max(s3, 0) * tail) * (0.35 + 0.65 * exp(-d3 * d3 * 1.5))
sky = 0.5 + 0.5 * sin(tau * (0.7 * px + now * 0.1) + 2 * sin(tau * (v * 1.3 - now * 0.1)))
palette("theme", 0.1 + 0.25 * sky) * 0.5 + palette("theme", 1) * max(f1, max(f2, f3))"""},
    "rain": {"title": "Rain", "palette": "ice", "params": [
        _p("count", "Columns", 6, 40, 1, 20), _p("density", "Drops in a column", 1, 4, 0.5, 2),
        _p("speed", "Falling speed", 0.05, 2, 0.05, 0.4), _p("tail", "Streak length", 0.1, 0.8, 0.05, 0.4)],
        "code": """lane = floor(u * count)
f = fract(v * density + move + hash(lane, 61))
s = max(1 - f / tail, 0)
palette("theme", 0.3 + 0.7 * s * s) * (s * s)"""},
    "scanner": {"title": "Scanner", "palette": "lava", "params": [
        _p("width", "Beam width", 0.03, 0.5, 0.01, 0.12), _p("angle", "Direction, turns", 0, 1, 0.025, 0),
        _p("speed", "Sweeps a second", 0.02, 1, 0.01, 0.1)],
        "code": _HEAD + """reach = abs(cos(tau * angle)) * w / h + abs(sin(tau * angle))
d = 0.5 + rotx(px, py, angle) / reach - (0.5 + 0.5 * sin(tau * move))
s = exp(-d * d / (2 * width * width))
palette("theme", 0.3 + 0.7 * s) * s"""},
    "helix": {"title": "Double helix", "palette": "neon", "params": [
        _p("turns", "Turns", 0.5, 4, 0.25, 1.5), _p("width", "Strand width", 0.03, 0.3, 0.01, 0.08),
        _p("amp", "Swing", 0.2, 1, 0.05, 0.75), _p("speed", "Speed", -1, 1, 0.01, 0.1),
        _extra("strands", "Strands", 2, 3, 1, 2), _extra("rungs", "Rungs (2 strands)", 0, 1, 0.05, 0),
        _extra("glow", "Background glow", 0, 0.6, 0.02, 0)],
        "code": _HEAD + """ph = tau * (v * turns - move)
swing = amp * 0.5 * w / h * sin(ph)
d1 = px - swing
d2 = px + swing
s1 = exp(-d1 * d1 / (2 * width * width)) * (0.55 + 0.45 * cos(ph))
s2 = exp(-d2 * d2 / (2 * width * width)) * (0.55 - 0.45 * cos(ph))
pair = mix(palette("theme", 0.85) * s2, palette("theme", 0.15) * s1, step(s2, s1))
g1 = exp(-(px - swing) * (px - swing) / (2 * width * width)) * (0.55 + 0.45 * cos(ph))
d3 = px - amp * 0.5 * w / h * sin(ph + tau / 3)
d4 = px - amp * 0.5 * w / h * sin(ph + tau * 2 / 3)
g2 = exp(-d3 * d3 / (2 * width * width)) * (0.55 + 0.45 * cos(ph + tau / 3))
g3 = exp(-d4 * d4 / (2 * width * width)) * (0.55 + 0.45 * cos(ph + tau * 2 / 3))
w1 = step(g2, g1) * step(g3, g1)
w2 = (1 - w1) * step(g3, g2)
triple = palette("theme", 0.15) * g1 * w1 + palette("theme", 0.5) * g2 * w2 + palette("theme", 0.85) * g3 * (1 - w1 - w2)
three = step(2.5, strands)
lit = max(g1, max(g2, g3)) if three > 0.5 else max(s1, s2)
rung = rungs * (1 - three) * smoothstep(0.3, 0, abs(cos(ph))) * step(abs(px), abs(swing))
back = mix(palette("theme", 0.1), palette("theme", 0.9), v) * glow
(triple if three > 0.5 else pair) + rgb(1, 1, 1) * rung * 0.8 + back * (1 - min(lit * 1.5 + rung, 1))"""},
    "checker": {"title": "Checkerboard", "palette": "neon", "params": [
        _p("count", "Cells across", 2, 12, 1, 6), _p("speed", "Speed", -1, 1, 0.01, 0.1)],
        "code": """cells = floor(u * count) + floor(v * h / w * count)
q = 0.5 + 0.5 * sin(tau * (move + fract(cells * 0.5)))
palette("theme", q)"""},
    "radar": {"title": "Radar sweep", "palette": "forest", "params": [
        _p("speed", "Turns a second", 0.02, 1, 0.01, 0.1), _p("tail", "Trail length", 0.1, 1, 0.05, 0.6),
        _p("cx", "Centre, across", 0, 1, 0.05, 0.5), _p("cy", "Centre height", 0, 1, 0.05, 0.5)],
        "code": _HEAD + """f = fract(atan2(py - (cy - 0.5), px - (cx - 0.5) * w / h) / tau - move)
s = max(1 - f / tail, 0)
palette("theme", 0.25 + 0.75 * s * s) * (s * s)"""},
    "pulse": {"title": "Heartbeat", "palette": "lava", "params": [
        _p("speed", "Beats a second", 0.05, 3, 0.05, 0.5), _p("spread", "Wave spread", 0, 2, 0.1, 0.6),
        _extra("beats", "New colour every beat", 0, 1, 1, 0)],
        "code": _HEAD + """beat = move - spread * dist(px, py, 0, -0.1) * 0.5
tt = fract(beat)
p1 = (tt - 0.1) / 0.09
p2 = (tt - 0.3) / 0.1
g = min(exp(-p1 * p1) + 0.7 * exp(-p2 * p2), 1)
(cpalette("theme", floor(beat) * 0.382) if beats > 0.5 else palette("theme", g)) * (0.08 + 0.92 * g)"""},
    "kaleidoscope": {"title": "Kaleidoscope", "palette": "rainbow", "warmup": 1.0, "params": [
        _p("mirrors", "Mirrors", 2, 12, 1, 6), _p("detail", "Detail", 1, 8, 0.5, 3.5),
        _p("speed", "Speed", -1, 1, 0.01, 0.15), _p("trail", "Trail", 0, 0.95, 0.05, 0.4)],
        "code": _HEAD + """m = mirror(atan2(py, px) / tau + move * 0.25, floor(mirrors + 0.5))
d = dist(px, py, 0, 0)
z = noise(d * cos(m * tau) * detail + move, d * sin(m * tau) * detail - move * 0.8) * 4 + d * 3 + m * 10
f = fract(z)
seam = smoothstep(0, 0.14, f) * smoothstep(1, 0.86, f)
mix(prev(x, y) * trail ** tick, cpalette("theme", floor(z) * 0.382 + move * 0.2), seam)"""},
    "mandala": {"title": "Mandala", "palette": "neon", "warmup": 1.0, "params": [
        _p("mirrors", "Mirrors (petals)", 3, 12, 1, 7), _p("width", "Line width", 0.03, 0.2, 0.01, 0.1),
        _p("speed", "Speed", -1, 1, 0.01, 0.15), _p("trail", "Trail", 0, 0.95, 0.05, 0.5),
        _extra("inner", "Inner flower, own speed", -1, 1, 0.01, 0), _extra("core", "Inner flower brightness", 0, 1, 0.05, 1),
        _extra("size", "Flower size", 0.6, 1.5, 0.05, 1)],
        "code": _HEAD + """d = dist(px, py, 0, 0)
ang = atan2(py, px) / tau
petals = floor(mirrors + 0.5)
g1 = smoothstep(width, 0, abs(d - (0.32 + 0.1 * cos(tau * (ang * petals + move))) * size))
g2 = smoothstep(width * 0.8, 0, abs(d - (0.16 + 0.06 * cos(tau * (ang * petals - move * 1.3 - move2))) * size))
g3 = smoothstep(width * 0.5, 0, abs(d - (0.46 + 0.04 * sin(tau * move * 0.5)) * size)) * 0.8
h1 = ang + move * 0.2
col = cpalette("theme", h1) * g1 + cpalette("theme", h1 + 0.5) * g2 * core + cpalette("theme", h1 + 0.25) * g3
mix(prev(x, y) * trail ** tick, col, sat(g1 + g2 + g3))"""},
    "tunnel": {"title": "Tunnel", "palette": "rainbow", "params": [
        _p("mirrors", "Mirrors (corners, 1 = round)", 1, 12, 1, 6), _p("rings", "Rings", 1, 8, 0.5, 3),
        _p("speed", "Speed (minus: inwards)", -2, 2, 0.05, 0.4), _p("trail", "Trail", 0.1, 1, 0.05, 0.7)],
        "code": _HEAD + """d = dist(px, py, 0, 0)
corners = floor(mirrors + 0.5)
d2 = d / (1 + 0.18 * cos(corners * atan2(py, px)) * step(2, corners))
q = max(d2, 0.001) ** 0.6 * rings * 1.5 - move
s = smoothstep(1 - trail, 1, fract(q)) * smoothstep(1, 0.92, fract(q))
cpalette("theme", floor(q) * 0.382) * s * sat(d * 5)"""},
}


# Every layer can be moved from the middle of the garland: a pattern is computed around the new centre, the picture of
# any other kind is moved with what leaves one edge coming back at the other. Variations leave it alone.
CENTRE = [_extra("cx", "Centre, across", 0, 1, 0.05, 0.5), _extra("cy", "Centre height", 0, 1, 0.05, 0.5)]
NO_CENTRE = ("twinkle", "noise", "stars", "glitter")  # every LED on its own
OWN_CENTRE = {"ripple": ("cx", "cy"), "pinwheel": ("cx", "cy"), "radar": ("cx", "cy"), "rings": ("cy",)}  # in their code


def _offset(kind: str, values: dict) -> tuple:
    """How far (across, up; in widths and heights of the garland) the layer is moved by CENTRE."""
    own = OWN_CENTRE.get(kind, ())
    return tuple(0.0 if key in own else values.get(key, 0.5) - 0.5 for key in ("cx", "cy"))


def _recentred(prep, du: float, dv: float):
    """`prep` seen from a centre moved by (du, dv): u v r a change, x y stay (prev() looks up LEDs by them)."""
    if not du and not dv:
        return prep
    x, y, u, v, _r, _a, i = prep.arrays
    px, py = (u - 0.5 - du) * prep.w, (v - 0.5 - dv) * prep.h
    out = copy.copy(prep)
    out.arrays = (x, y, u - du, v - dv, np.hypot(px, py), np.arctan2(py, px) / formula.TAU, i)
    return out


def _moved_leds(prep, du: float, dv: float) -> np.ndarray:
    """For every LED the LED that shows its picture when the picture is moved by (du, dv), wrapping at the edges."""
    u, v = prep.arrays[2], prep.arrays[3]
    gu = (u[:, None] - du) % 1.0 - u[None, :]
    gv = (v[:, None] - dv) % 1.0 - v[None, :]
    gu, gv = gu - np.round(gu), gv - np.round(gv)  # the shorter way round
    return np.argmin((gu * prep.w) ** 2 + (gv * prep.h) ** 2, axis=1)


def _ball_params() -> list:
    return [_p(k, label, lo, hi, step, particles.DEFAULTS[k]) for k, label, lo, hi, step, _b in particles.SCHEMA]


TYPES = {
    **{k: {"title": v["title"], "kind": "pattern", "palette": v["palette"], "params": v["params"] + [SHIFT], "choices": {}, "jump": None, "warmup": v.get("warmup", 1.0)}
       for k, v in PATTERNS.items()},
    "balls": {"title": "Balls", "kind": "particles", "palette": "rainbow", "params": _ball_params(), "jump": "the balls fly up", "warmup": 1.0,
              "choices": {"on_hit": {"label": "When two balls hit", "options": particles.ON_HIT, "default": particles.DEFAULTS["on_hit"]}}},
    **{k: {**{f: v[f] for f in ("title", "kind", "palette", "params", "jump", "warmup")}, "choices": {}} for k, v in sims.TYPES.items()},
    # mixed "on top" from the start: it is made to sit over a calm layer
    "sparks": {"title": "Sparks", "kind": "particles", "palette": "starlight", "params": sparks.PARAMS, "choices": sparks.CHOICES,
               "jump": "a burst of sparks", "warmup": 1.0, "blend": "over"},
}


for _kind, _t in TYPES.items():
    if _kind not in NO_CENTRE:
        _have = {p["key"] for p in _t["params"]} | ({"cy"} if "cy" in OWN_CENTRE.get(_kind, ()) else set())
        _t["params"] = _t["params"] + [p for p in CENTRE if p["key"] not in _have]


# ---- validation ---------------------------------------------------------------------------------------------

def _clamp(v, lo, hi, default) -> float:
    try:
        v = float(default if v is None or v == "" else v)
    except (TypeError, ValueError):
        raise ValueError("a setting must be a number") from None
    return min(hi, max(lo, v)) if math.isfinite(v) else float(default)


def _palette_spec(spec, default: str):
    """A palette name, or 2-6 colours of its own."""
    if isinstance(spec, list):
        cols = [str(c).lower() for c in spec][:6]
        if len(cols) < 2 or not all(HEX_RE.match(c) for c in cols):
            raise ValueError("own colours: 2 to 6 colours like #ff8800")
        return cols
    return str(spec or default)


def sensor_clean(d: dict) -> dict:
    """The settings of a sensor (sensors.clean); an entity is required."""
    s = sensors.clean(d or {})
    if not s["entity"]:
        raise ValueError("pick a sensor")
    return s


def default_layer(kind: str, lid: str) -> dict:
    t = TYPES[kind]
    params = {p["key"]: p["default"] for p in t["params"]}
    params.update({k: c["default"] for k, c in t["choices"].items()})
    return {"id": lid, "type": kind, "mapping": "plane", "params": params, "palette": None, "blend": t.get("blend", "screen"), "opacity": 1.0, "base": 0.0,
             "mask": {"type": "none", "from": 0.0, "to": 1.0, "invert": False}}


def default_item(kind: str, name: str = "") -> dict:
    return {"name": name, "brightness": 0.9, "event": "none",
            "colors": {"mode": "fixed", "palettes": [TYPES[kind]["palette"]], "at": []},
            "layers": [default_layer(kind, "l1")], "bind": {}}


def slots(layers: list, mode: str) -> dict:
    """{slot: (lo, hi)} of the sliders, (None, None) for a sensor without a slider."""
    out = {"brightness": (0.05, 1.0), "event": (None, None), **{s: (None, None) for s in JUMP_SLOTS}}
    if mode != "fixed":
        out["colors"] = (None, None)
    for ly in layers:
        out[f"{ly['id']}.opacity"] = (0.0, 1.0)
        out[f"{ly['id']}.base"] = (0.0, 1.0)
        for p in TYPES[ly["type"]]["params"]:
            out[f"{ly['id']}.{p['key']}"] = (p["min"], p["max"])
    return out


def clean(item: dict) -> dict:
    """The full item, validated (bindings carry their sensor settings)."""
    name = str(item.get("name", "")).strip()
    if name and not formula.NAME_RE.match(name):
        raise ValueError("name: 1-32 letters, digits, space, _ or -")
    src = item.get("layers") or []
    if not 1 <= len(src) <= MAX_LAYERS:
        raise ValueError(f"an effect needs 1 to {MAX_LAYERS} layers")
    layers, ids = [], set()
    for ly in src:
        kind, lid = ly.get("type"), str(ly.get("id", ""))
        if kind not in TYPES:
            raise ValueError(f"unknown kind of layer {kind!r}")
        if not ID_RE.match(lid) or lid in ids:
            raise ValueError("bad layer id")
        ids.add(lid)
        base = default_layer(kind, lid)
        mapping = ly.get("mapping", item.get("mapping"))  # up to 0.48 the effect had one mapping for all its layers
        base["mapping"] = mapping if mapping in device.MAPPINGS else "plane"
        given = ly.get("params") or {}
        for p in TYPES[kind]["params"]:
            base["params"][p["key"]] = _clamp(given.get(p["key"]), p["min"], p["max"], p["default"])
        for k, c in TYPES[kind]["choices"].items():
            base["params"][k] = given.get(k) if given.get(k) in c["options"] else c["default"]
        base["palette"] = None if not ly.get("palette") else _palette_spec(ly["palette"], "rainbow")
        base["blend"] = ly.get("blend") if ly.get("blend") in compose.BLENDS else "screen"
        base["opacity"] = _clamp(ly.get("opacity"), 0.0, 1.0, 1.0)
        base["base"] = _clamp(ly.get("base"), 0.0, 1.0, 0.0)
        m = ly.get("mask") or {}
        base["mask"] = {"type": m.get("type") if m.get("type") in compose.MASKS else "none",
                        "from": _clamp(m.get("from"), 0.0, 1.0, 0.0), "to": _clamp(m.get("to"), 0.0, 1.0, 1.0),
                        "invert": bool(m.get("invert"))}
        layers.append(base)

    col = item.get("colors") or {}
    mode = col.get("mode") if col.get("mode") in COLOR_MODES else "fixed"
    default = TYPES[layers[0]["type"]]["palette"]
    pals = [_palette_spec(p, default) for p in (col.get("palettes") or [default])][:4]
    if mode != "fixed" and len(pals) < 2:
        pals.append("ocean")
    pals = pals[:1] if mode == "fixed" else pals[:2] if mode == "blend" else pals
    at = []
    if mode == "steps":
        given = list(col.get("at") or [])
        at = sorted(_clamp(given[i] if i < len(given) else None, 0.0, 1.0, (i + 1) / len(pals)) for i in range(len(pals) - 1))

    bind = {}
    known = slots(layers, mode)
    pushes = {}  # slot of the sensor -> (slot it pushes, value), checked when all bindings are known
    for slot, b in (item.get("bind") or {}).items():
        if slot not in known:  # a removed layer, or colours that do not follow a sensor any more
            continue
        lo, hi = known[slot]
        out = {"sensor": sensor_clean(b.get("sensor"))}
        if lo is not None:
            out["from"] = _clamp(b.get("from"), lo, hi, lo)
            out["to"] = _clamp(b.get("to"), lo, hi, hi)
        if b.get("jump") in jumps.ACTIONS and slot != "event":  # the event sensor has the action of the effect
            out["jump"] = b["jump"]
        if slot in JUMP_SLOTS:
            out.setdefault("jump", "ring")
        if out.get("jump") == "push":
            pushes[slot] = (str(b.get("push") or ""), b.get("push_to"))
        if HEX_RE.match(str(b.get("color") or "").lower()):
            out["color"] = b["color"].lower()
        bind[slot] = out
    taken = set()
    for slot, (target, to) in pushes.items():
        lo, hi = known.get(target, (None, None))
        # no two sensors on one slider: the pushed one has no sensor (or this one) and nothing else pushes it
        if lo is None or (target in bind and target != slot) or target in taken:
            bind[slot]["push"] = ""  # nothing to push yet
            continue
        taken.add(target)
        bind[slot].update(push=target, push_to=_clamp(to, lo, hi, hi))
    return {"name": name,
            "shape": item.get("shape") if item.get("shape") in SHAPES else "any",
            "brightness": _clamp(item.get("brightness"), 0.05, 1.0, 0.9),
            "event": item.get("event") if item.get("event") in EVENTS else "none",
            "colors": {"mode": mode, "palettes": pals, "at": at}, "layers": layers, "bind": bind}


# ---- the store ----------------------------------------------------------------------------------------------

def _path():
    return device.DATA_DIR / "wizard.json"


def _read() -> dict:
    try:
        return json.loads(_path().read_text())
    except FileNotFoundError:
        return {}


def stored() -> list:
    """The saved effects as they are on disk."""
    return _read().get("items", [])


def _write(items: list, seeded: list | None = None) -> None:
    seeded = _read().get("seeded", []) if seeded is None else seeded
    device.DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _path().with_name("wizard.json.tmp")
    tmp.write_text(json.dumps({"schema": SCHEMA, "items": items, "seeded": seeded}, indent=1))
    os.replace(tmp, _path())


def _shown(record: dict) -> dict:
    """A stored record as the page gets it: complete, with where the effect comes from."""
    return {**clean(record), "origin": record.get("origin", USER)}


def load() -> list:
    return [_shown(i) for i in stored()]


def templates() -> list:
    """The starting points: one effect of one layer for every kind, without sensors. Made anew on every call and never
    stored, so they cannot be changed, deleted or played, and an update of the add-on may improve them."""
    return [{**clean(default_item(k, TYPES[k]["title"])), "origin": "template"} for k in TYPES]


def get(name: str) -> dict | None:
    it = next((i for i in stored() if i["name"] == name), None)
    return None if it is None else _shown(it)


def names() -> list:
    return [i["name"] for i in stored()]


def delete(name: str) -> None:
    _write([i for i in stored() if i["name"] != name])


def save(item: dict, orig: str | None) -> dict:
    """Save one effect (replacing `orig`). An effect of the add-on cannot be replaced or renamed, only copied. Returns the
    effect as saved."""
    record = clean(item)
    if not record["name"]:
        raise ValueError("give the effect a name")
    if record["name"] != orig and record["name"] in names():
        raise ValueError(f"an effect named {record['name']!r} already exists")
    items = stored()
    at = next((i for i, it in enumerate(items) if it["name"] == orig), None)
    if at is not None and items[at].get("origin") == ADDON:
        raise ValueError("an effect of the add-on cannot be changed: save a copy under another name")
    record["origin"] = USER
    if at is None:
        items.append(record)
    else:
        items[at] = record
    _write(items)
    return _shown(record)


# ---- ready effects ------------------------------------------------------------------------------------------

REMOVED_KINDS = {"bars": "0.42", "readings": "0.63"}  # kinds of layers of older versions -> the version that removed them


def drop_removed() -> list:
    """Takes the layers of removed kinds out of the saved effects, with their sensors and the pushes aimed at them (an
    effect with no layer left goes too), keeping a copy of the file. Without this one such layer would fail the whole
    Library. Returns the names of the changed effects."""
    data = _read()
    items, changed, found = [], [], set()
    for it in data.get("items", []):
        gone = {ly.get("id"): ly["type"] for ly in it["layers"] if ly.get("type") in REMOVED_KINDS}
        if not gone:
            items.append(it)
            continue
        changed.append(it["name"])
        found.update(gone.values())
        layers = [ly for ly in it["layers"] if ly.get("type") not in REMOVED_KINDS]
        if not layers:
            continue
        bind = {s: b for s, b in it.get("bind", {}).items() if s.partition(".")[0] not in gone}
        bind = {s: {**b, "push": ""} if b.get("push", "").partition(".")[0] in gone else b for s, b in bind.items()}
        items.append({**it, "layers": layers, "bind": bind})
    if changed:
        version = max(REMOVED_KINDS[k] for k in found)
        shutil.copy2(_path(), _path().with_name(f"wizard.json.before-{version}"))
        _write(items, data.get("seeded", []))
    return changed


def migrate_mapping() -> list:
    """Up to 0.48 a saved effect had one mapping for all its layers; every layer gets its own copy, keeping a copy of
    the file. Returns the names of the changed effects."""
    data = _read()
    items, changed = [], []
    for it in data.get("items", []):
        if "mapping" in it:
            changed.append(it["name"])
            old = it["mapping"]
            it = {k: v for k, v in it.items() if k != "mapping"}
            it["layers"] = [{"mapping": old, **ly} for ly in it["layers"]]
        items.append(it)
    if changed:
        shutil.copy2(_path(), _path().with_name("wizard.json.before-0.49"))
        _write(items, data.get("seeded", []))
    return changed


def migrate_centre() -> list:
    """Up to 0.57 the centre height of ripples, pinwheel and radar was 0.4 by default; saved effects that still have it get
    0.5, keeping a copy of the file. Done once (marked in `seeded`): 0.4 set later stays. Returns the changed effects."""
    data = _read()
    done = data.get("seeded", [])
    if CENTRE_DONE in done:
        return []
    items, changed = data.get("items", []), []
    for it in items:
        for ly in it["layers"]:
            if ly.get("type") in ("ripple", "pinwheel", "radar") and ly.get("params", {}).get("cy") == 0.4:
                ly["params"]["cy"] = 0.5
                changed.append(it["name"])
    if changed:
        shutil.copy2(_path(), _path().with_name("wizard.json.before-0.58"))
    _write(items, done + [CENTRE_DONE])
    return list(dict.fromkeys(changed))


def migrate_origin() -> list:
    """Up to 1.1 nothing told where a saved effect came from. One that still has a name the add-on gave (a kind of layer
    or a ready effect) is the add-on's, every other one the user's; a copy of the file is kept. Returns the names of the
    changed effects."""
    data = _read()
    items = data.get("items", [])
    old = [it for it in items if "origin" not in it]
    if not old:
        return []
    ours = {t["title"] for t in TYPES.values()} | {e["item"]["name"] for e in ready.EFFECTS}
    for it in old:
        it["origin"] = ADDON if it["name"] in ours else USER
    shutil.copy2(_path(), _path().with_name("wizard.json.before-1.2"))
    _write(items, data.get("seeded", []))
    return [it["name"] for it in old]


def migrate_balls() -> list:
    """The two effects of the old particle page are the add-on's too; up to 1.2 they counted as the user's. A copy of the
    file is kept. Done once (marked in `seeded`): an effect saved under such a name later stays the user's. Returns the
    changed effects."""
    data = _read()
    done = data.get("seeded", [])
    if BALLS_DONE in done:
        return []
    items = data.get("items", [])
    found = [it for it in items if it["name"] in BALL_EFFECTS and it.get("origin") != ADDON]
    for it in found:
        it["origin"] = ADDON
    if found:
        shutil.copy2(_path(), _path().with_name("wizard.json.before-1.3"))
    _write(items, done + [BALLS_DONE])
    return [it["name"] for it in found]


def seed_ready() -> list:
    """One saved effect for every kind of layer, so each can be played (and joins `random`) without any set-up, and the
    two-layer effects of ready.py. Each is offered once: a deleted one does not come back. A name that is in use is left
    alone. Returns the added names."""
    drop_removed()
    migrate_mapping()
    migrate_centre()
    migrate_origin()
    migrate_balls()
    data = _read()
    done, items = list(data.get("seeded", [])), data.get("items", [])
    new = [k for k in TYPES if k not in done]
    offer = [(k, default_item(k, TYPES[k]["title"])) for k in new]
    offer += [("ready:" + e["key"], e["item"]) for e in ready.EFFECTS if "ready:" + e["key"] not in done]
    if not offer:
        return []
    used = {i["name"] for i in items}
    added = []
    for _, item in offer:
        if item["name"] not in used:
            items.append({**clean(item), "origin": ADDON})
            added.append(item["name"])
    _write(items, done + [k for k, _ in offer])
    return added


# ---- palettes -----------------------------------------------------------------------------------------------

def rename_palette(old: str, new: str) -> None:
    items = stored()
    before = json.dumps(items)
    for it in items:
        it["colors"]["palettes"] = [new if p == old else p for p in it["colors"]["palettes"]]
        for ly in it["layers"]:
            if ly.get("palette") == old:
                ly["palette"] = new
    if json.dumps(items) != before:
        _write(items)


# ---- the live scene -----------------------------------------------------------------------------------------

def _palette_of(spec) -> palettes.Palette:
    if isinstance(spec, list):
        return palettes.Palette([[i / (len(spec) - 1), c] for i, c in enumerate(spec)])
    return palettes.get(spec)


def _mix(a: palettes.Palette, b: palettes.Palette, k: float) -> palettes.Palette:
    if k <= 0.002:
        return a
    if k >= 0.998:
        return b
    x = np.array(a.lut, dtype=np.float64) * (1 - k) + np.array(b.lut, dtype=np.float64) * k
    return palettes.Palette.from_lut([tuple(c) for c in x.tolist()], a.closed and b.closed)


def _turned(pal: palettes.Palette, k: float) -> palettes.Palette:
    """The palette with every hue turned by k of the colour wheel; white, grey and black stay."""
    lut = []
    for c in pal.lut:
        h, s, v = colorsys.rgb_to_hsv(*c)
        lut.append(colorsys.hsv_to_rgb((h + k) % 1.0, s, v))
    return palettes.Palette.from_lut(lut, pal.closed)


class _Pattern:
    def __init__(self, kind: str, prep):
        self.keys = [p["key"] for p in PATTERNS[kind]["params"]]
        self.second = "move2" in PATTERNS[kind]["code"]  # the running total of a second speed, "inner"
        self.fn = formula.compile_formula(PATTERNS[kind]["code"], tuple(self.keys) + ("move", "tick") + (("move2",) if self.second else ()))
        self.prep = prep
        self.prevfn, self.fb = formula.make_prev(prep, 1.0) if self.fn.uses_prev else (None, {})
        self.move = self.move2 = 0.0
        self.prev = None
        self.offset = (0.0, 0.0)  # of the centre, set by the scene before every frame

    def render(self, values: dict, choices: dict, pal, el: float, dt: float, thrown: bool):
        self.move += values["speed"] * dt
        args = [values[k] for k in self.keys] + [self.move, dt * 12]
        if self.second:
            self.move2 += values["inner"] * dt
            args.append(self.move2)
        prep = _recentred(self.prep, *self.offset)
        out = formula.eval_frame(self.fn, prep, (el / 10.0) % 1.0, el, 1.0, args,
                                 1.0, self.prevfn, pal)
        a = np.frombuffer(out, dtype=np.uint8).astype(np.float64)
        if self.prev is not None:  # no strobing
            lim = max(1.0, MAX_SLEW * dt)
            a = self.prev + np.clip(a - self.prev, -lim, lim)
        self.prev = a
        self.fb["frame"] = a.astype(np.uint8).tobytes()
        return a.reshape(-1, 3)


class _Balls:
    def __init__(self, layout, params: dict, seed):
        self.scene = particles.ParticleScene({"params": {**params, "count": int(round(params["count"]))}}, layout,
                                             source=lambda inp: (None, None), history=lambda inp: [], seed=seed)
        self.scene.shade = None  # the composite is dimmed once
        self.pal = None

    def render(self, values: dict, choices: dict, pal, el: float, dt: float, thrown: bool):
        s = self.scene
        s.p.update(values)
        s.p["on_hit"] = choices["on_hit"]
        if len(s.pos) != int(round(values["count"])) or abs(float(s.rad[0] / s.jit[0]) - values["radius"]) > 1e-9:
            s.resize(values["count"], values["radius"])
            self.pal = None
        if pal is not self.pal:
            s.recolor(pal)
            self.pal = pal
        if thrown:
            s.throw()
        step = min(0.25, dt)
        s.step(step)
        return np.frombuffer(s.paint(step), dtype=np.uint8).astype(np.float64).reshape(-1, 3)


class LayeredScene:
    """The face live.LiveStream and the browser preview use: frame, values, set_manual, fire, trk."""

    def __init__(self, item: dict, layout: list, source=None, history=None, seed: int | None = None):
        self.layout = layout  # where the LEDs really are (device.render_layout without a mapping)
        self.shade = getattr(layout, "shade", None)
        self.n = len(layout)
        self._mapped: dict = {}  # mapping -> (layout, formula.Prepared)
        self.source = source or hadata.read_input
        self.live = source is None  # reads the subscription of hadata.WATCHER
        self.prefetch = history is None and hadata.available()
        if history is None:
            history = (lambda i: hadata.history(i["entity"], InputTracker.WINDOW_S / 60)) if self.prefetch else (lambda i: [])
        self.history = history
        self.seed = seed
        self.t0 = time.time()
        self.last = None
        self.trk: dict = {}
        self._moves: dict = {}  # layer id -> (offset, _moved_leds)
        self.states: dict = {}  # layer id -> (type, the object that renders the layer, or None, mapping)
        self.col_fade = None    # [progress, step, palette shown] of the colour steps
        self._col_cache: dict = {}
        self.kicks_seen = 0
        self.pushes: dict = {}  # slot -> (value, how far 0..1) while a jump pushes its slider
        self.jumps = jumps.Jumps(layout, seed)
        self.apply(item)

    def apply(self, item: dict) -> None:
        """New settings while the scene runs: sensors and layers that stay keep their state."""
        item = clean(item)
        masks = {ly["id"]: np.array(compose.mask_values(self._on(ly["mapping"])[0], ly["mask"]))[:, None] for ly in item["layers"]}
        if self.live:
            with timing.step("sensor values"):
                hadata.WATCHER.prime({b["sensor"]["entity"] for b in item["bind"].values()})
        if self.prefetch:  # one request for all the sensors instead of one each
            try:
                with timing.step("history"):
                    hadata.prefetch_history({b["sensor"]["entity"] for b in item["bind"].values()
                                             if b["sensor"]["auto"] and not b["sensor"]["attribute"]}, InputTracker.WINDOW_S / 60)
            except Exception as exc:
                log.info("no history: %s", exc)
        trk = {}
        for slot, b in item["bind"].items():
            old = self.trk.get(slot)
            if old is not None and all(old.inp[k] == v for k, v in b["sensor"].items()):
                trk[slot] = old
                continue
            s = b["sensor"]
            t = InputTracker(s, time.time())
            if s["auto"] and not s["attribute"]:
                try:
                    with timing.step(f"history of {s['entity']}"):
                        t.seed(self.history(s), time.time())
                except Exception as exc:
                    log.info("no history for %s: %s", s["entity"], exc)
            trk[slot] = t
        states = {}
        for ly in item["layers"]:
            old = self.states.get(ly["id"])
            states[ly["id"]] = old if old and old[0] == ly["type"] and old[2] == ly["mapping"] else (ly["type"], None, ly["mapping"])
        self.masks, self.trk, self.states, self.item = masks, trk, states, item
        self._col_cache, self.col_fade = {}, None
        self._turn_cache: dict = {}  # layer id -> (palette, shift, the turned palette)
        self.pushes = {}
        self.kicks_seen = trk["event"].count if "event" in trk else 0
        self.jumps_seen = {slot: trk[slot].count for slot, b in item["bind"].items() if "jump" in b}

    def _on(self, mapping: str) -> tuple:
        """(layout, formula.Prepared) of the garland laid out by `mapping`."""
        if mapping not in self._mapped:
            lay = device.mapped(self.layout, mapping)
            self._mapped[mapping] = (lay, formula.Prepared(lay))
        return self._mapped[mapping]

    def _value(self, slot: str, fixed: float) -> float:
        b = self.item["bind"].get(slot)
        v = fixed if b is None or "from" not in b else b["from"] + (b["to"] - b["from"]) * self.trk[slot].value
        push = self.pushes.get(slot)
        return v if push is None else v + (push[0] - v) * push[1]

    def _shifted(self, lid: str, pal: palettes.Palette, shift: float) -> palettes.Palette:
        k = round(shift * 200) % 200 / 200
        if not k:
            return pal
        old = self._turn_cache.get(lid)
        if old is None or old[0] is not pal or old[1] != k:
            old = self._turn_cache[lid] = (pal, k, _turned(pal, k))
        return old[2]

    def _pal(self, spec) -> palettes.Palette:
        key = json.dumps(spec)
        if key not in self._col_cache:
            self._col_cache[key] = _palette_of(spec)
        return self._col_cache[key]

    def _colors(self, dt: float) -> palettes.Palette:
        col = self.item["colors"]
        pals = [self._pal(p) for p in col["palettes"]]
        if col["mode"] == "fixed" or "colors" not in self.trk:
            return pals[0]
        v = self.trk["colors"].value
        if col["mode"] == "blend":
            k = round(v * 50) / 50  # 50 shades are enough and the palette is not rebuilt for every frame
            key = f"mix{k}"
            if key not in self._col_cache:
                self._col_cache[key] = _mix(pals[0], pals[1], k)
            return self._col_cache[key]
        step = sum(1 for a in col["at"] if v >= a)
        if self.col_fade is None:
            self.col_fade = [1.0, step, pals[step]]
        if step != self.col_fade[1]:  # start a new fade from what is shown now
            shown = _mix(self.col_fade[2], pals[self.col_fade[1]], self.col_fade[0])
            self.col_fade = [0.0, step, shown]
        if self.col_fade[0] >= 1.0:
            return pals[step]
        self.col_fade[0] = min(1.0, self.col_fade[0] + dt / 1.5)
        return _mix(self.col_fade[2], pals[step], self.col_fade[0])

    def _jump_color(self, slot: str, colors: palettes.Palette) -> np.ndarray:
        """The colour of a sensor: its own, else one of the colours of its layer or the effect."""
        own = self.item["bind"][slot].get("color")
        if own:
            return np.array([int(own[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)
        lid, _, key = slot.partition(".")
        ly = next((ly for ly in self.item["layers"] if ly["id"] == lid), None)
        pal = colors if ly is None or ly["palette"] is None else self._pal(ly["palette"])
        order = [s for s, b in self.item["bind"].items() if b.get("jump") in jumps.COLOURED or s == "event"]
        v = 0.35 + 0.65 * ((0.15 + order.index(slot) * 0.618) % 1.0)
        return np.array(pal.lut[int(v * 255 + 0.5)], dtype=np.float64)

    def set_manual(self, name: str, value) -> None:
        self.trk[name].manual = None if value is None else min(1.0, max(0.0, float(value)))

    def fire(self, name: str) -> None:
        self.trk[name].fire(time.time())

    def values(self) -> dict:
        return {n: {"raw": t.raw, "value": round(t.value, 3), "kick": round(t.kick, 2), "count": t.count} for n, t in self.trk.items()}

    def frame(self, now: float | None = None) -> bytes:
        now = time.time() if now is None else now
        dt = 0.08 if self.last is None else max(0.001, min(2.0, now - self.last))
        self.last = now
        for t in self.trk.values():
            raw, _norm = self.source(t.inp)
            t.update(raw, dt, now)
        event, ev = self.item["event"], self.trk.get("event")
        thrown = False
        if ev is not None and ev.count != self.kicks_seen:
            self.kicks_seen = ev.count
            thrown = event == "throw"
            fired = event
        else:
            fired = None
        self.pushes = {b["push"]: (b["push_to"], min(1.0, self.trk[slot].kick))
                       for slot, b in self.item["bind"].items() if b.get("push") and self.trk[slot].kick > 0.01}
        colors = self._colors(dt)
        if fired in ("ring", "comet"):
            self.jumps.start(fired, self._jump_color("event", colors))
        el = now - self.t0
        out = np.zeros((self.n, 3))
        under = None  # the picture of the layer below as it was rendered, for the sparks that follow it
        for n, ly in enumerate(self.item["layers"]):
            lid, kind = ly["id"], ly["type"]
            values = {p["key"]: self._value(f"{lid}.{p['key']}", ly["params"][p["key"]]) for p in TYPES[kind]["params"]}
            pal = colors if ly["palette"] is None else self._pal(ly["palette"])
            if "shift" in values:
                pal = self._shifted(lid, pal, values["shift"])
            state = self.states[lid][1]
            if state is None:
                layout, prep = self._on(ly["mapping"])
                if kind == "balls":
                    state = _Balls(layout, {**values, "on_hit": ly["params"]["on_hit"]}, self.seed)
                elif kind == "sparks":
                    state = sparks.Sparks(layout, self.seed)
                elif kind in sims.TYPES:
                    state = sims.TYPES[kind]["cls"](layout, self.seed)
                else:
                    state = _Pattern(kind, prep)
                self.states[lid] = (kind, state, ly["mapping"])
            if kind == "sparks":
                state.below = under
            offset = _offset(kind, values)
            if isinstance(state, _Pattern):
                state.offset = offset
            src = state.render(values, ly["params"], pal, el, dt, thrown)
            if not isinstance(state, _Pattern) and any(offset):
                old = self._moves.get(lid)
                if old is None or old[0] != (offset, ly["mapping"]):
                    old = self._moves[lid] = ((offset, ly["mapping"]), _moved_leds(self._on(ly["mapping"])[1], *offset))
                src = src[old[1]]
            under = src
            level = self._value(f"{lid}.base", ly["base"])
            if level > 0:  # an even base under the layers above
                src = compose.even(src, level, pal.at(0.5))
            alpha = self.masks[lid] * self._value(f"{lid}.opacity", ly["opacity"])
            out += (compose.blend_np("normal" if n == 0 else ly["blend"], out, src) - out) * alpha
        flare = [self.trk[slot].kick for slot, b in self.item["bind"].items() if b.get("jump") == "brighten"]
        if event == "brighten" and ev is not None:
            flare.append(ev.kick)
        if max(flare, default=0.0) > 0:  # before the master brightness: the flare stays within it
            self.jumps.brighten(out, max(flare))
        bright = self._value("brightness", self.item["brightness"])
        out *= bright
        if event == "flash" and ev is not None:
            out += (255 * bright - out).clip(0) * 0.7 * ev.kick
        if event == "burst" and ev is not None and ev.count:
            self.jumps.burst(out, self._jump_color("event", colors) * bright, ev.kick)
        for slot, seen in self.jumps_seen.items():
            t, action = self.trk[slot], self.item["bind"][slot]["jump"]
            if action in ("flash", "burst") and t.count:  # t.kick fades by itself
                getattr(self.jumps, action)(out, self._jump_color(slot, colors) * bright, t.kick)
            if t.count != seen:
                self.jumps_seen[slot] = t.count
                if action in ("ring", "comet"):
                    self.jumps.start(action, self._jump_color(slot, colors))
        self.jumps.paint(out, dt, bright)
        if self.shade:
            out *= np.asarray(self.shade)[:, None]
        return np.clip(out, 0, 255).astype(np.uint8).tobytes()


def clip(item: dict, layout: list, seconds: float = 4.0, fps: int = 10, source=None, pause=None) -> list:
    """A short loop for a thumbnail: frames with the current values of the sensors (no history, a fixed start)."""
    scene = LayeredScene(item, layout, source=source or hadata.snapshot_source(), history=lambda i: [], seed=1)
    warmup = max(TYPES[ly["type"]]["warmup"] for ly in scene.item["layers"])  # unseen: balls spread, snow and waves get going
    frames, unseen = [], int(warmup * fps)
    for k in range(unseen + int(seconds * fps)):
        t0 = time.perf_counter()
        frame = scene.frame(scene.t0 + (k / fps if k < unseen else warmup + (k - unseen) / fps))
        if k >= unseen:
            frames.append(frame)
        if pause:
            pause(time.perf_counter() - t0)  # for the background: gives the streams their turn
    return frames


# ---- thumbnails that are kept ---------------------------------------------------------------------------------
# A clip is computed once: again only when what it shows changes (the effect, the layout, its palettes) or the code that
# draws it. It keeps the sensor values of the time it was made.

CLIP_DISK_MAX = 600  # files in DATA_DIR/clips, left out of backups; about 20 MB for 600 LEDs
CLIP_MEM_MAX = 300
_clips: OrderedDict = OrderedDict()  # key -> frames
_clips_lock = threading.Lock()
# the modules that have no say in how a clip looks; every other one is part of the key, so an update draws anew
_NOT_DRAWING = {"__init__", "ahead", "cleanup", "live", "main", "mqtt_bridge", "picked", "ready", "rounds", "scan", "tryon", "variations"}
_CODE = hashlib.sha1(b"".join(p.read_bytes() for p in sorted(Path(__file__).parent.glob("*.py"))
                              if p.stem not in _NOT_DRAWING)).hexdigest()


def clips_dir() -> Path:
    return device.DATA_DIR / "clips"


def layout_key(layout: list) -> str:
    shape = [[p["x"], p["y"]] for p in layout]
    return hashlib.sha1(json.dumps([_CODE, shape, getattr(layout, "shade", None), getattr(layout, "back", None)]).encode()).hexdigest()


def clip_key(item: dict, base: str) -> str:
    """`base` is layout_key of the garland. The name of an effect and where it is from do not change the picture."""
    shown = {k: v for k, v in item.items() if k not in ("name", "origin")}
    # the browser writes 1.0 as 1: the same effect from the page and from the file must have one key
    shown = json.loads(json.dumps(shown), parse_float=lambda s: int(float(s)) if float(s).is_integer() else float(s))
    refs = [r for r in (item.get("colors") or {}).get("palettes", []) + [ly.get("palette") for ly in item.get("layers", [])]
            if isinstance(r, str)]
    own = sorted((p["name"], p["stops"]) for p in palettes.custom() if p["name"] in refs)
    return hashlib.sha1(json.dumps([base, shown, own], sort_keys=True).encode()).hexdigest()


def _clip_read(key: str) -> list | None:
    path = clips_dir() / key
    try:
        data = path.read_bytes()
        size, raw = int.from_bytes(data[:4], "big"), zlib.decompress(data[4:])
        os.utime(path)
        return [raw[i:i + size] for i in range(0, len(raw), size)]
    except (OSError, ValueError, zlib.error):
        return None


def _clip_write(key: str, frames: list) -> None:
    folder = clips_dir()
    tmp = folder / f"{key}.{threading.get_ident()}.tmp"
    try:
        folder.mkdir(parents=True, exist_ok=True)
        tmp.write_bytes(len(frames[0]).to_bytes(4, "big") + zlib.compress(b"".join(frames), 1))
        os.replace(tmp, folder / key)
        files = list(folder.iterdir())
        if len(files) > CLIP_DISK_MAX:
            for old in sorted(files, key=lambda f: f.stat().st_mtime)[:len(files) - CLIP_DISK_MAX]:
                old.unlink(missing_ok=True)
    except OSError as exc:
        log.warning("a thumbnail could not be kept: %s", exc)


def clip_cached(item: dict, layout: list, base: str | None = None) -> tuple:
    """(frames, key) of `clip`; the key is None when the picture must not be kept: the sensors could not be read."""
    key = clip_key(item, base or layout_key(layout))
    with _clips_lock:
        frames = _clips.get(key)
    if frames is None:
        frames = _clip_read(key)
    else:
        try:
            os.utime(clips_dir() / key)
        except OSError:
            pass
    if frames is None:
        source = hadata.snapshot_source()
        frames = clip(item, layout, source=source)
        if getattr(source, "failed", False):
            return frames, None
        _clip_write(key, frames)
    with _clips_lock:
        _clips[key] = frames
        _clips.move_to_end(key)
        while len(_clips) > CLIP_MEM_MAX:
            _clips.popitem(last=False)
    return frames, key


def clip_ahead(item: dict, layout: list, key: str, pause) -> bool:
    """Computes one clip and keeps it on the disk only; False when it must not be kept (the sensors could not be read)."""
    source = hadata.snapshot_source()
    frames = clip(item, layout, source=source, pause=pause)
    if getattr(source, "failed", False):
        return False
    _clip_write(key, frames)
    return True


# How a thumbnail is sent. For every channel of every LED: its values over the loop in 32 shades, each as the change from
# the one before (mostly none), all compressed; the page unpacks it (`unpackClip`). False: every frame in full, as up to
# 1.6.1. Kept pictures are as computed, the shades are dropped only on the way out.
CLIP_PACKED = True


def clip_wire(frames: list) -> str | list:
    """A thumbnail in base64: one packed string, or a string a frame."""
    if not CLIP_PACKED:
        return [base64.b64encode(f).decode() for f in frames]
    a = np.frombuffer(b"".join(frames), np.uint8).reshape(len(frames), -1).T  # (channel of a LED, frame)
    a = (((a.astype(np.uint16) * 31 + 127) // 255 * 255 + 15) // 31).astype(np.uint8)
    return base64.b64encode(zlib.compress(np.diff(a, axis=1, prepend=np.uint8(0)).tobytes(), 6)).decode()


# ---- the chart of the sensor picker --------------------------------------------------------------------------

def sensor_history(sensor: dict, points: list, t1: float, minutes: float = 30.0) -> dict:
    """The last half hour as the effect would see it: values every 10 s, and where the jumps are (0..1 of the period)."""
    t0 = t1 - minutes * 60
    series = hadata.resample(points, t0, t1, int(minutes * 60))  # one value a second
    if not series:
        return {"points": [], "jumps": [], "lo": None, "hi": None}
    lo, hi = min(series), max(series)
    inp = sensor
    if sensor["auto"]:  # one range for the whole chart, not a sliding one
        span = max(float(sensor["span"]), abs(sensor["max"] - sensor["min"]) * 0.05, 1e-9)
        a, b = (lo, hi) if hi - lo >= span else ((lo + hi - span) / 2, (lo + hi + span) / 2)
        inp = {**sensor, "min": a, "max": b, "auto": False}
    trk = InputTracker(inp, t0)
    jumps = []
    for i, v in enumerate(series):
        count = trk.count
        trk.update(v, 1.0, t0 + i + 1)
        if trk.count != count:
            jumps.append(round((i + 1) / (minutes * 60), 4))
    return {"points": series[9::10], "jumps": jumps, "lo": lo, "hi": hi}
