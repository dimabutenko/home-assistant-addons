"""What an effect knows about a sensor (InputTracker), and the line numbers of a formula mistake. No HA needed."""
import sys
from harness import *  # noqa
from app import channels, formula, live

bad = []


def tracker(**kw):
    return live.InputTracker(channels.clean({"entity": "sensor.x", "min": 0, "max": 100, "smooth": 0, "kick": 0.2, **kw}), 0.0)


def feed(t, raw, start: int, n: int):
    for k in range(start, start + n):
        t.update(raw, 0.1, k * 0.1)


# a jump is one event with a direction; it fades
t = tracker()
feed(t, 10.0, 1, 100)
if t.count or abs(t.value - 0.1) > 1e-9:
    bad.append(f"a steady sensor: count {t.count}, value {t.value}")
feed(t, 90.0, 101, 1)
if (t.count, t.dir) != (1, 1) or t.kick < 0.9 or t.age != 0.0:
    bad.append(f"a jump up: {t.count} {t.dir} {t.kick} {t.age}")
feed(t, 90.0, 102, 60)
if t.count != 1 or t.kick > 0.05 or abs(t.phase - (0.1 * 100 * 0.1 + 0.9 * 61 * 0.1)) > 1e-6:
    bad.append(f"after the jump: {t.count} {t.kick} {t.phase}")

# not available: the default value of the channel; by hand wins over the sensor
t = tracker(default=0.8)
feed(t, None, 1, 5)
if t.raw is not None or abs(t.value - 0.8) > 1e-9:
    bad.append(f"default: {t.raw} {t.value}")
t.manual = 0.25
feed(t, 90.0, 6, 5)
if abs(t.value - 0.25) > 1e-9 or abs(t.raw - 25.0) > 1e-9:
    bad.append(f"by hand: {t.raw} {t.value}")

# an auto range starts from the history
t = tracker(auto=True)
t.seed([40.0, 50.0, 60.0], 0.0)
t.update(55.0, 0.1, 0.1)
if abs(t.value - 0.75) > 1e-9:
    bad.append(f"auto range: {t.value}")

# a mistake on line 3 of a formula is reported with the line
try:
    fn = formula.compile_formula('a1 = 1\nb1 = 2\nc1 = sin(palette("fire", u))\ngray(c1)')
    formula.eval_frame(fn, formula.Prepared(layouts()["tree"]), 0.0, 0.0, 1.0, [], 0.9)
    bad.append("no error raised")
except formula.FormulaError as e:
    if e.line != 3:
        bad.append(f"line {e.line} != 3")
print("\n".join(bad) or "ALL OK")
sys.exit(1 if bad else 0)
