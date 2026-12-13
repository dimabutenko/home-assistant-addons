"""The palette "theme" of a formula (the colours a layer passes in) and the choice of the effects of a `random` round.
Run from twinkly_garland/: python tests/test_theme.py"""
import random
import sys

from harness import *  # noqa
from app import formula, rounds

bad = []
lay = layouts()["wall"]


def one(code, theme=None):
    fn = formula.compile_formula(code)
    prep = formula.Prepared(lay)
    return [formula.eval_frame(fn, prep, (f * 0.137) % 1.0, 2.0 + f * 0.5, 1.0, [], 0.9, None, 1.0, theme) for f in range(N_FRAMES)]


# 1. palette("theme") is the palette that is passed in, cpalette too, rainbow without one; the hidden name stays hidden
for name in ("ocean", "neon"):
    if one('palette("theme", u)', name) != one(f'palette("{name}", u)'):
        bad.append(f"palette theme != {name}")
    if one('cpalette("theme", u * 3 + now)', name) != one(f'cpalette("{name}", u * 3 + now)'):
        bad.append(f"cpalette theme != {name}")
if one('palette("theme", u)') != one('palette("rainbow", u)'):
    bad.append("default palette is not rainbow")
for code in ('palette("themes", u)', "gray(_theme)"):
    try:
        one(code)
        bad.append(f"accepted: {code!r}")
    except formula.FormulaError:
        pass

# 2. a round: shapes, a shared effect, joining
effects = [{"name": n, "shape": s} for n, s in (("w1", "wall"), ("w2", "wall"), ("t1", "tree"), ("a1", "any"), ("a2", "any"))]
rng = random.Random(3)
shared = 0
for _ in range(300):
    p = rounds.plan(effects, {"lamp": "wall", "tree": "tree"}, {"lamp": None, "tree": None}, [], rng=rng)
    got = {d: g["scene"] for g in p["groups"] for d in g["devices"]}
    if got["lamp"] not in ("w1", "w2", "a1", "a2") or got["tree"] not in ("t1", "a1", "a2"):
        bad.append(f"round gave {got}")
        break
    shared += got["lamp"] == got["tree"]
    if got["lamp"] in ("a1", "a2") and got["tree"] != got["lamp"]:
        bad.append(f"an 'any' effect of the wall was not shared: {got}")
        break
if not shared:
    bad.append("the garlands never shared an effect")
# no effect for a shape: an error for that garland only
p = rounds.plan([s for s in effects if s["shape"] == "wall"], {"lamp": "wall", "tree": "tree"}, {}, [], rng=rng)
errs = {d: g["error"] for g in p["groups"] for d in g["devices"]}
if errs["lamp"] or not errs["tree"]:
    bad.append(f"errors {errs}")
# a garland that asks a moment after another one gets its effect if it may play it
p = rounds.plan(effects, {"tree": "tree"}, {"tree": None}, ["a1"], rng=rng)
if p["groups"][0]["scene"] != "a1":
    bad.append(f"follow: {p}")
p = rounds.plan(effects, {"tree": "tree"}, {"tree": None}, ["w1"], rng=rng)
if p["groups"][0]["scene"] not in ("t1", "a1", "a2"):
    bad.append(f"follow with another shape: {p}")
# the running effect is not picked again; with nothing else it is kept
p = rounds.plan(effects, {"lamp": "wall"}, {"lamp": "w1"}, [], rng=rng)
if p["groups"][0]["scene"] == "w1":
    bad.append("the running effect was picked again")
p = rounds.plan(effects[:1], {"lamp": "wall"}, {"lamp": "w1"}, [], rng=rng)
if not p["groups"][0]["kept"]:
    bad.append("the only effect was not kept")

print("\n".join(bad) or "ALL OK")
sys.exit(1 if bad else 0)
