"""The final catalogue: python render_final.py <layout.json> <out dir>.

effects_layers: the 12 two-layer effects with calmer, more even, many-coloured bases;
sparks_basic / sparks_nature: the spark behaviours, each over its own calm many-coloured base.
The first 12 effects (render.py) are liked as they are and are not rendered again.
Sheets (sheet_*.png) are written to the current folder.
"""
import os
import sys
from pathlib import Path

HERE = Path(__file__).parent
layout, out = sys.argv[1], Path(sys.argv[2])


def run(script, folder, edits):
    src = (HERE / script).read_text(encoding="utf-8")
    for old, new in edits:
        assert old in src, (script, old)
        src = src.replace(old, new)
    (out / folder).mkdir(parents=True, exist_ok=True)
    sys.argv = [script, layout, str(out / folder)]
    exec(compile(src, script, "exec"), {"__file__": str(HERE / script), "__name__": "catalogue"})
    os.replace("sheet.png", f"sheet_{folder}.png")
    print("done", folder)


run("render_layers.py", "effects_layers", [
    ("(0.30 + 0.20 * np.clip(slow, 0, 1))", "(0.25 + 0.13 * np.clip(slow, 0, 1))"),
    ('pal("8000ff 2040ff", h(0, 1)), wave(0.25 * t + h(0, 2))',
     'pal("8000ff 2040ff 00a0a0", wave(0.7 * Y - 0.08 * t)), wave(0.8 * X + 0.5 * Y - 0.1 * t)'),
    ("wave(ph + 0.22 * t))", "wave(X + 0.6 * Y - 0.1 * t))"),
    ('pal("00a040 008060", h(0, 13))', 'pal("00a040 008070 204090", wave(0.6 * Y + X - 0.07 * t))'),
    ('solid("a0a0c0"), wave(0.3 * t + h(0, 16))',
     'pal("4050c0 a060b0 30a0a0", wave(0.6 * Y + 0.4 * X - 0.08 * t)), wave(Y - 0.1 * t)'),
    ("pal(stops, hue), h(0, 19))", "pal(stops, hue), wave(X - 0.1 * t))"),
    ('pal("0040c0 00b090", h(0, 28))', 'pal("0040c0 00b090 6030a0", wave(Y + X - 0.07 * t))'),
    ('solid("1030a0"), wave(0.3 * t + h(0, 28))',
     'pal("1030a0 401890 005070", wave(Y - 0.06 * t)), wave(X - 0.1 * t)'),
    ("0.5 * h(0, 31))", "0.5 * wave(X - 0.1 * t))"),
])

CALM = '''
BASES = ("102080 006070 401870", "300860 701050 102070", "003830 104090 003050", "401050 802030 201860",
         "004050 205030 102060", "201070 005080 500850", "501820 302060 104050", "083858 381868 083830",
         "282870 582048 084848")


def calmed(fn, k):
    def frame(t):
        colour = pal(BASES[k], 0.5 + 0.5 * np.sin(2 * np.pi * (0.55 * Y + 0.4 * X - 0.05 * t + 0.11 * k)))
        level = (0.24 + 0.06 * np.sin(2 * np.pi * (0.8 * X - 0.3 * Y + 0.07 * t))) ** 2.2
        BASE[:] = colour / colour.max(1)[:, None] * level[:, None]
        return fn(t)
    frame.__name__ = fn.__name__
    return frame


EFFECTS = [(name, calmed(fn, i)) for i, (name, fn) in enumerate(EFFECTS)]
'''
for script, folder in (("render_sparks.py", "sparks_basic"), ("render_nature.py", "sparks_nature")):
    run(script, folder, [('_tail = "MS, SECONDS"', CALM + '\n_tail = "MS, SECONDS"')])
