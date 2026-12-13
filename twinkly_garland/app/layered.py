"""Layered live effects, set up in the wizard: 1-4 layers (a pattern or particles) mixed with the blends and
masks of compose.py, with sensors on any slider, on the colours and on events.

A pattern is a ready formula of the formula engine, so it can be shown and copied to the Formulas tab (one way only:
an edited formula does not turn back into layers). Balls are the particle engine of particles.py; the other particles and
the simulations are in sims.py, the readings layer in readings.py. A new kind of layer is one more entry of sims.TYPES and one more class with `render`.

The item the wizard works with:
    {name, mapping, brightness, event: none|flash|ring|throw,
     colors: {mode: fixed|blend|steps, palettes: [name or ["#rrggbb", ...]], at: [0..1, ...]},
     layers: [{id, type, params{}, palette: null (the colours of the effect)|name|[...], blend, opacity, mask{},
              readings: [{id, level, x, y}] (a "readings" layer only)}],
     bind: {slot: {sensor{entity, attribute, min, max, smooth, kick, auto, ...}, channel, from, to,
                   jump: ring|flash|brighten|push (what this sensor does when it jumps, jumps.py), color: "#rrggbb" of it,
                   push: slot of the slider it pushes, push_to: the value the slider jumps to before it glides back}}}
A slot is "brightness", "<layer>.opacity", "<layer>.<param>", "<layer>.<reading id>", "colors", "event" or
"jump1".."jump8" (a sensor only for a jump: it drives nothing). A slider takes one sensor: its own or one that pushes it.
In DATA_DIR/wizard.json a binding keeps only the channel id (and from / to, jump, color): the sensor settings live in the channel.
"""
import colorsys
import json
import logging
import math
import os
import random
import re
import time

import numpy as np

from . import channels, compose, device, formula, hadata, jumps, palettes, particles, readings, sims
from .live import MAX_SLEW, InputTracker

log = logging.getLogger("twinkly.layered")

SCHEMA = 1
MAX_LAYERS = 4
ID_RE = re.compile(r"^[a-z0-9]{1,8}$")
HEX_RE = re.compile(r"^#[0-9a-f]{6}$")
COLOR_MODES = ("fixed", "blend", "steps")
EVENTS = ("none", "flash", "ring", "throw", "brighten", "burst", "comet")
JUMP_SLOTS = tuple(f"jump{n}" for n in range(1, 9))
SHAPES = ("any", "wall", "tree")  # the garlands a live:random round may give the effect to
SENSOR_FIELDS = ("entity", "attribute", "min", "max", "smooth", "kick", "auto")  # what the wizard edits


def _p(key, label, lo, hi, step, default):
    return {"key": key, "label": label, "min": lo, "max": hi, "step": step, "default": default}


# every pattern layer can turn the hues of its colours; not a variable of the pattern code (LayeredScene turns the palette)
SHIFT = _p("shift", "Colour shift, turns", 0, 1, 0.01, 0)


def _extra(key, label, lo, hi, step, default):
    """A setting that changes what the pattern draws; at its default the picture is the plain one. Variations leave it alone."""
    return {**_p(key, label, lo, hi, step, default), "extra": True}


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
        _p("cx", "Centre, across", 0, 1, 0.05, 0.5), _p("cy", "Centre height", 0, 1, 0.05, 0.4)],
        "code": _HEAD + """s = 0.5 + 0.5 * sin(tau * (dist(px, py, (cx - 0.5) * w / h, cy - 0.5) * rings - move))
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
        _p("cx", "Centre, across", 0, 1, 0.05, 0.5), _p("cy", "Centre height", 0, 1, 0.05, 0.4)],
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
    "bars": {"title": "Equalizer bars", "palette": "sunset", "params": [
        _p("count", "Bars", 3, 20, 1, 10), _p("level", "Height", 0, 0.85, 0.05, 0.75),
        _p("speed", "Speed", 0.02, 1, 0.01, 0.2)],
        "code": """pos = u * count
col = floor(pos)
gap = step(0.12, fract(pos)) * step(fract(pos), 0.88)
beat = move * (0.5 + hash(col, 71)) + hash(col, 72)
top = 0.15 + level * (0.5 + 0.5 * sin(tau * beat))
body = palette("theme", v / top) * 0.8
mix(body, palette("theme", 1), step(top - 0.07, v)) * (gap * step(v, top))"""},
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
        _p("cx", "Centre, across", 0, 1, 0.05, 0.5), _p("cy", "Centre height", 0, 1, 0.05, 0.4)],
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


def _ball_params() -> list:
    return [_p(k, label, lo, hi, step, particles.DEFAULTS[k]) for k, label, lo, hi, step, _b in particles.SCHEMA]


TYPES = {
    **{k: {"title": v["title"], "kind": "pattern", "palette": v["palette"], "params": v["params"] + [SHIFT], "choices": {}, "jump": None, "warmup": v.get("warmup", 1.0)}
       for k, v in PATTERNS.items()},
    "balls": {"title": "Balls", "kind": "particles", "palette": "rainbow", "params": _ball_params(), "jump": "the balls fly up", "warmup": 1.0,
              "choices": {"on_hit": {"label": "When two balls hit", "options": particles.ON_HIT, "default": particles.DEFAULTS["on_hit"]}}},
    **{k: {**{f: v[f] for f in ("title", "kind", "palette", "params", "jump", "warmup")}, "choices": {}} for k, v in sims.TYPES.items()},
    "readings": {"title": "Readings", "kind": "readings", "palette": "rainbow", "params": readings.PARAMS, "jump": None, "warmup": 1.0,
                 "choices": {"look": {"label": "Shown as", "options": readings.LOOKS, "default": readings.LOOKS[0]}},
                 "readings": readings.DEFAULTS, "max_readings": readings.MAX_READINGS},
}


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
    """The settings of a sensor as a channel has them (channels.clean): the wizard edits SENSOR_FIELDS."""
    s = channels.clean(d or {})
    if not s["entity"]:
        raise ValueError("pick a sensor")
    return s


def default_layer(kind: str, lid: str) -> dict:
    t = TYPES[kind]
    params = {p["key"]: p["default"] for p in t["params"]}
    params.update({k: c["default"] for k, c in t["choices"].items()})
    layer = {"id": lid, "type": kind, "params": params, "palette": None, "blend": "screen", "opacity": 1.0,
             "mask": {"type": "none", "from": 0.0, "to": 1.0, "invert": False}}
    if "readings" in t:
        layer["readings"] = [dict(r) for r in t["readings"]]
    return layer


def default_item(kind: str, name: str = "") -> dict:
    return {"name": name, "mapping": "plane", "brightness": 0.9, "event": "none",
            "colors": {"mode": "fixed", "palettes": [TYPES[kind]["palette"]], "at": []},
            "layers": [default_layer(kind, "l1")], "bind": {}}


def slots(layers: list, mode: str) -> dict:
    """{slot: (lo, hi)} of the sliders, (None, None) for a sensor without a slider."""
    out = {"brightness": (0.05, 1.0), "event": (None, None), **{s: (None, None) for s in JUMP_SLOTS}}
    if mode != "fixed":
        out["colors"] = (None, None)
    for ly in layers:
        out[f"{ly['id']}.opacity"] = (0.0, 1.0)
        for p in TYPES[ly["type"]]["params"]:
            out[f"{ly['id']}.{p['key']}"] = (p["min"], p["max"])
        for r in ly.get("readings", ()):
            out[f"{ly['id']}.{r['id']}"] = (0.0, 1.0)
    return out


def _readings(given) -> list:
    """The readings of a layer: 1 to MAX_READINGS, each with an id r1.., a level for when no sensor drives it and a place."""
    given = list(given or readings.DEFAULTS)
    if not 1 <= len(given) <= readings.MAX_READINGS:
        raise ValueError(f"a readings layer needs 1 to {readings.MAX_READINGS} readings")
    out, ids = [], set()
    for r in given:
        rid = str(r.get("id", ""))
        if not re.fullmatch(readings.ID_PREFIX + r"[0-9]{1,2}", rid) or rid in ids:
            raise ValueError("bad reading id")
        ids.add(rid)
        out.append({"id": rid, **{k: _clamp(r.get(k), 0.0, 1.0, 0.5) for k in ("level", "x", "y")}})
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
        given = ly.get("params") or {}
        for p in TYPES[kind]["params"]:
            base["params"][p["key"]] = _clamp(given.get(p["key"]), p["min"], p["max"], p["default"])
        for k, c in TYPES[kind]["choices"].items():
            base["params"][k] = given.get(k) if given.get(k) in c["options"] else c["default"]
        base["palette"] = None if not ly.get("palette") else _palette_spec(ly["palette"], "rainbow")
        base["blend"] = ly.get("blend") if ly.get("blend") in compose.BLENDS else "screen"
        base["opacity"] = _clamp(ly.get("opacity"), 0.0, 1.0, 1.0)
        m = ly.get("mask") or {}
        base["mask"] = {"type": m.get("type") if m.get("type") in compose.MASKS else "none",
                        "from": _clamp(m.get("from"), 0.0, 1.0, 0.0), "to": _clamp(m.get("to"), 0.0, 1.0, 1.0),
                        "invert": bool(m.get("invert"))}
        if "readings" in base:
            base["readings"] = _readings(ly.get("readings"))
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
        out = {"sensor": sensor_clean(b.get("sensor")), "channel": str(b.get("channel") or "")}
        if lo is not None:
            out["from"] = _clamp(b.get("from"), lo, hi, lo)
            out["to"] = _clamp(b.get("to"), lo, hi, hi)
        if b.get("apply") in ("everywhere", "here"):
            out["apply"] = b["apply"]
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
    return {"name": name, "mapping": item.get("mapping") if item.get("mapping") in device.MAPPINGS else "plane",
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
    """The saved effects as they are on disk (bindings: channel, from, to)."""
    return _read().get("items", [])


def _write(items: list, seeded: list | None = None) -> None:
    seeded = _read().get("seeded", []) if seeded is None else seeded
    device.DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _path().with_name("wizard.json.tmp")
    tmp.write_text(json.dumps({"schema": SCHEMA, "items": items, "seeded": seeded}, indent=1))
    os.replace(tmp, _path())


def hydrate(item: dict) -> dict:
    """A saved effect with the settings of its channels filled in (a channel that is gone drops the binding)."""
    bind = {}
    for slot, b in item.get("bind", {}).items():
        c = channels.get(b["channel"])
        if c is None:
            log.warning("effect %s: the channel %s of %s does not exist any more", item.get("name"), b["channel"], slot)
            continue
        bind[slot] = {**b, "sensor": {k: c[k] for k in channels.FIELDS}}
    return {**item, "bind": bind}


def load() -> list:
    return [clean(hydrate(i)) for i in stored()]


def get(name: str) -> dict | None:
    it = next((i for i in stored() if i["name"] == name), None)
    return None if it is None else clean(hydrate(it))


def names() -> list:
    return [i["name"] for i in stored()]


def channel_users() -> dict:
    """{channel id: [effect names]}: keeps the channels of the effects from being deleted."""
    out: dict = {}
    for it in stored():
        for b in it.get("bind", {}).values():
            if it["name"] not in out.setdefault(b["channel"], []):
                out[b["channel"]].append(it["name"])
    return out


def move_channel(src: str, dst: str) -> None:
    """Two channels were merged."""
    items = stored()
    for it in items:
        for b in it.get("bind", {}).values():
            if b["channel"] == src:
                b["channel"] = dst
    if items:
        _write(items)


def delete(name: str) -> None:
    _write([i for i in stored() if i["name"] != name])


def _same(cur: dict, sensor: dict) -> bool:
    return channels.merge_key(cur) == channels.merge_key(sensor)


def save(item: dict, orig: str | None, users: dict) -> dict:
    """Save one effect (replacing `orig`) and put every sensor into a channel behind the scenes.
    A changed scale or reaction of a channel that others read needs a decision: {"ask": [...]} is returned and nothing is
    changed; the binding then carries "apply": "everywhere" or "here". `users` = who reads every channel."""
    item = clean(item)
    if not item["name"]:
        raise ValueError("give the effect a name")
    if item["name"] != orig and item["name"] in names():
        raise ValueError(f"an effect named {item['name']!r} already exists")
    plan, ask = [], []
    for slot, b in item["bind"].items():
        s, cur = b["sensor"], channels.get(b["channel"]) if b["channel"] else None
        if cur is not None and cur.get("kind", "value") == "value":
            s = {**s, **{k: cur[k] for k in ("default", "span", "on_states")}}  # not edited by the wizard
        else:
            cur = None
        if cur is not None and _same(cur, s):
            plan.append((b, "keep", cur["id"], s))
        elif cur is None or (cur["entity"], cur["attribute"]) != (s["entity"], s["attribute"]):
            plan.append((b, "new", None, s))
        else:
            u = users.get(cur["id"], {"scenes": []})
            others = sorted({n for n in u["scenes"] if n != orig})
            # another slider of this effect that still reads the old settings
            own = any(o is not b and o["channel"] == cur["id"] and _same(cur, o["sensor"]) for o in item["bind"].values())
            if others and not b.get("apply"):
                ask.append({"slot": slot, "channel": cur["name"], "used_by": others})
            elif own or (others and b["apply"] == "here"):
                plan.append((b, "new", None, s))
            else:
                plan.append((b, "update", cur["id"], s))
    if ask:
        return {"ask": ask}
    for b, action, cid, s in plan:
        if action == "new":
            cid = channels.ensure(s)
        elif action == "update":
            channels.update(cid, {k: s[k] for k in SENSOR_FIELDS})
        b["channel"] = cid
    keep = ("channel", "from", "to", "jump", "color", "push", "push_to")
    record = {**item, "bind": {slot: {k: v for k, v in b.items() if k in keep} for slot, b in item["bind"].items()}}
    items = stored()
    at = next((i for i, it in enumerate(items) if it["name"] == orig), None)
    if at is None:
        items.append(record)
    else:
        items[at] = record
    _write(items)
    return {"item": clean(hydrate(record))}


# ---- ready effects ------------------------------------------------------------------------------------------

def seed_ready(taken: set) -> list:
    """One saved effect for every kind of layer, so each can be played (and joins live:random) without any set-up.
    Every kind is offered once: a deleted one does not come back. A name that is in use (`taken`: formulas) is left alone. The file is copied to wizard.json.bak before the first change. Returns the added names."""
    data = _read()
    done, items = list(data.get("seeded", [])), data.get("items", [])
    new = [k for k in TYPES if k not in done and k != "readings"]  # nothing to show without sensors picked
    if not new:
        return []
    used = set(taken) | {i["name"] for i in items}
    added = []
    for kind in new:
        name = TYPES[kind]["title"]
        if name not in used:
            items.append(clean(default_item(kind, name)))
            added.append(name)
    bak = _path().with_name("wizard.json.bak")
    if _path().exists() and not bak.exists():
        bak.write_bytes(_path().read_bytes())
    _write(items, done + new)
    return added


# ---- upgrades -----------------------------------------------------------------------------------------------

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


def adopt_particles(found: list) -> list:
    """The particle effects of 0.30 and earlier (particles.validate_item) as effects with one "balls" layer. Their
    sensors stay on the same channels. Safe to repeat. Returns the added names."""
    items = stored()
    added = []
    for p in found:
        def usable(cid):
            c = channels.get(cid) if cid else None
            return c is not None and c.get("kind", "value") == "value" and bool(c.get("entity"))

        base = re.sub(r"[^A-Za-z0-9 _-]", "_", p["name"]).strip() or "Balls"
        item = default_item("balls", base)
        item["brightness"] = 1.0
        ly = item["layers"][0]
        ly["params"].update({k: p["params"][k] for k in ly["params"]})
        item["colors"]["palettes"] = [p["params"]["palette"]]
        bind = {f"l1.{k}": dict(b) for k, b in p["bind"].items() if usable(b["channel"])}
        if usable(p["kick"]):
            item["event"] = "throw"
            bind["event"] = {"channel": p["kick"]}
        record = {**clean({**item, "bind": {}}), "bind": bind}
        name, n = base, 2
        while any(i["name"] == name and {**i, "name": ""} != {**record, "name": ""} for i in items):
            name, n = f"{base[:29]} {n}", n + 1
        if not any(i["name"] == name for i in items):
            items.append({**record, "name": name})
            added.append(name)
    if added:
        bak = _path().with_name("wizard.json.bak-particles")
        if _path().exists() and not bak.exists():
            bak.write_bytes(_path().read_bytes())
        _write(items)
    return added


# ---- variations ---------------------------------------------------------------------------------------------

def variations(item: dict, n: int = 6, rng=None) -> list:
    """Random settings and colours of the same layers (sensors, masks and names stay)."""
    rng = rng or random.Random()
    item = clean(item)
    out = []
    for _ in range(n):
        v = json.loads(json.dumps(item))
        for ly in v["layers"]:
            for p in TYPES[ly["type"]]["params"]:
                if p is SHIFT or p.get("extra") or f"{ly['id']}.{p['key']}" in v["bind"]:
                    continue
                lo, hi = p["min"], p["max"]
                x = rng.uniform(lo + (hi - lo) * 0.1, hi - (hi - lo) * 0.2)
                ly["params"][p["key"]] = round(min(hi, max(lo, lo + round((x - lo) / p["step"]) * p["step"])), 4)
        if v["colors"]["mode"] == "fixed":
            v["colors"]["palettes"] = [rng.choice(palettes.theme_names() + ["fire", "lava"])]
        out.append(clean(v))
    return out


# ---- a layer as a formula -----------------------------------------------------------------------------------

def to_formula(item: dict, index: int) -> dict:
    """One pattern layer as a formula: {code, params, inputs: [(name, sensor)], notes}. Sliders become parameters, sensors
    on the sliders become inputs. Blend, mask, opacity and colours that follow a sensor are not part of one formula."""
    item = clean(item)
    ly = item["layers"][index]
    if TYPES[ly["type"]]["kind"] != "pattern":
        raise ValueError("only a pattern layer can be written as a formula")
    pat = PATTERNS[ly["type"]]
    head, params, inputs, notes = [], [], [], []
    for p in pat["params"]:
        key = p["key"]
        b = item["bind"].get(f"{ly['id']}.{key}")
        if b:
            alias = f"s_{key}"
            inputs.append((alias, b["sensor"]))
            head.append(f"{key} = {b['from']:g} + {b['to'] - b['from']:g} * {alias}")
        else:
            params.append({"name": key, "label": p["label"], "min": p["min"], "max": p["max"], "step": p["step"],
                           "default": ly["params"][key]})
    b = item["bind"].get(f"{ly['id']}.speed")
    if b:  # the running total: the speed follows the sensor without jumps of the picture
        head.append(f"move = {b['from']:g} * now + {b['to'] - b['from']:g} * s_speed_phase")
    else:
        head.append("move = now * speed")
    if "move2" in pat["code"]:
        b = item["bind"].get(f"{ly['id']}.inner")
        head.append(f"move2 = {b['from']:g} * now + {b['to'] - b['from']:g} * s_inner_phase" if b else "move2 = now * inner")
    if "tick" in pat["code"]:
        head.append("tick = 1")  # the Formulas tab plays at 12 frames a second
    pal = ly["palette"] or item["colors"]["palettes"][0]
    code = pat["code"]
    if isinstance(pal, str):
        code = code.replace('"theme"', json.dumps(pal))
    else:
        notes.append("own colours cannot be named in a formula: it uses the theme palette")
    if ly["palette"] is None and item["colors"]["mode"] != "fixed":
        notes.append("the colours of a formula do not follow the sensor: the first palette is used")
    if len(item["layers"]) > 1 or ly["opacity"] < 1 or ly["mask"]["type"] != "none":
        notes.append("only this layer: no blending, mask or opacity")
    if ly["params"]["shift"] or f"{ly['id']}.shift" in item["bind"]:
        notes.append("the colour shift is not part of a formula")
    if any(b.get("push", "").startswith(f"{ly['id']}.") for b in item["bind"].values()):
        notes.append("jumps do not push the parameters of a formula")
    return {"code": "\n".join(head) + "\n" + code, "params": params, "inputs": inputs, "notes": notes}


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

    def render(self, values: dict, choices: dict, pal, el: float, dt: float, thrown: bool):
        self.move += values["speed"] * dt
        args = [values[k] for k in self.keys] + [self.move, dt * 12]
        if self.second:
            self.move2 += values["inner"] * dt
            args.append(self.move2)
        out = formula.eval_frame(self.fn, self.prep, (el / 10.0) % 1.0, el, 1.0, args,
                                 1.0, self.prevfn, 1.0, pal)
        a = np.frombuffer(out, dtype=np.uint8).astype(np.float64)
        if self.prev is not None:  # no strobing, as in a formula scene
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
    """The same face as live.LiveScene (frame, values, set_manual, fire, trk, theme), so live.LiveStream can stream it."""

    def __init__(self, item: dict, layout: list, source=None, history=None, seed: int | None = None):
        self.layout = layout
        self.shade = getattr(layout, "shade", None)
        self.prep = formula.Prepared(layout)
        self.source = source or hadata.read_input
        if history is None:
            history = (lambda i: hadata.history(i["entity"], InputTracker.WINDOW_S / 60)) if hadata.available() else (lambda i: [])
        self.history = history
        self.seed = seed
        self.t0 = time.time()
        self.last = None
        self.trk: dict = {}
        self.states: dict = {}  # layer id -> (type, the object that renders the layer, or None)
        self.col_fade = None    # [progress, step, palette shown] of the colour steps
        self._col_cache: dict = {}
        self.kicks_seen = 0
        self.pushes: dict = {}  # slot -> (value, how far 0..1) while a jump pushes its slider
        self.jumps = jumps.Jumps(layout, seed)
        self.apply(item)

    def apply(self, item: dict) -> None:
        """New settings while the scene runs: sensors and layers that stay keep their state."""
        item = clean(item)
        masks = {ly["id"]: np.array(compose.mask_values(self.layout, ly["mask"]))[:, None] for ly in item["layers"]}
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
                    t.seed(self.history(s), time.time())
                except Exception as exc:
                    log.info("no history for %s: %s", s["entity"], exc)
            trk[slot] = t
        states = {}
        for ly in item["layers"]:
            old = self.states.get(ly["id"])
            states[ly["id"]] = old if old and old[0] == ly["type"] else (ly["type"], None)
        self.masks, self.trk, self.states, self.item = masks, trk, states, item
        self._col_cache, self.col_fade = {}, None
        self._turn_cache: dict = {}  # layer id -> (palette, shift, the turned palette)
        self.pushes = {}
        self.kicks_seen = trk["event"].count if "event" in trk else 0
        self.jumps_seen = {slot: trk[slot].count for slot, b in item["bind"].items() if "jump" in b}
        first = item["colors"]["palettes"][0]
        self.theme = {"palette": first if isinstance(first, str) else "own colours", "pace": 1.0}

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
        """The colour of a sensor: its own, else that of its reading, else one of the colours of its layer or the effect."""
        own = self.item["bind"][slot].get("color")
        if own:
            return np.array([int(own[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)
        lid, _, key = slot.partition(".")
        ly = next((ly for ly in self.item["layers"] if ly["id"] == lid), None)
        pal = colors if ly is None or ly["palette"] is None else self._pal(ly["palette"])
        ids = [r["id"] for r in ly.get("readings", ())] if ly else []
        if key in ids:  # the colour the reading has in the picture (readings.py)
            v = 0.35 + 0.65 * ids.index(key) / max(1, len(ids) - 1)
        else:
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
        out = np.zeros((self.prep.n, 3))
        for n, ly in enumerate(self.item["layers"]):
            lid, kind = ly["id"], ly["type"]
            values = {p["key"]: self._value(f"{lid}.{p['key']}", ly["params"][p["key"]]) for p in TYPES[kind]["params"]}
            pal = colors if ly["palette"] is None else self._pal(ly["palette"])
            if "shift" in values:
                pal = self._shifted(lid, pal, values["shift"])
            state = self.states[lid][1]
            if state is None:
                if kind == "balls":
                    state = _Balls(self.layout, {**values, "on_hit": ly["params"]["on_hit"]}, self.seed)
                elif kind == "readings":
                    state = readings.Readings(self.layout, self.seed)
                elif kind in sims.TYPES:
                    state = sims.TYPES[kind]["cls"](self.layout, self.seed)
                else:
                    state = _Pattern(kind, self.prep)
                self.states[lid] = (kind, state)
            if kind == "readings":
                values["readings"] = [(self._value(f"{lid}.{r['id']}", r["level"]), r["x"], r["y"]) for r in ly["readings"]]
            src = state.render(values, ly["params"], pal, el, dt, thrown)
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


def clip(item: dict, layout: list, seconds: float = 4.0, fps: int = 10, source=None) -> list:
    """A short loop for a thumbnail: frames with the current values of the sensors (no history, a fixed start)."""
    scene = LayeredScene(item, layout, source=source, history=lambda i: [], seed=1)
    warmup = max(TYPES[ly["type"]]["warmup"] for ly in scene.item["layers"])  # unseen: balls spread, snow and waves get going
    for k in range(int(warmup * fps)):
        scene.frame(scene.t0 + k / fps)
    return [scene.frame(scene.t0 + warmup + k / fps) for k in range(int(seconds * fps))]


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
