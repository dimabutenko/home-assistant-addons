"""Checks of the "Sparks" layer. Run: python tests/test_sparks.py"""
import itertools
import time

import numpy as np

import harness  # noqa: F401  (test data directory and import path)
from app import layered, sparks

LAYOUT = harness.layouts()["wall"]
NO_HA = {"source": lambda inp: (None, None), "history": lambda inp: [], "seed": 3}


def scene(lay=LAYOUT, **params):
    item = layered.default_item("sparks")
    item["layers"][0]["params"].update(params)
    return layered.LayeredScene(item, lay, **NO_HA)


def run(s, n, step=0.1) -> np.ndarray:
    """(frames, LEDs): the brightest channel of every LED."""
    return np.array([np.frombuffer(s.frame(s.t0 + k * step), dtype=np.uint8).reshape(-1, 3).max(axis=1) for k in range(n)], dtype=float)


def variants():
    for order in sparks.ORDERS:
        for born in sparks.BORN:
            yield {"order": order, "born": born}
    for rhythm, born in itertools.product(sparks.RHYTHMS, sparks.BORN):
        yield {"rhythm": rhythm, "born": born}
    for k, c in sparks.CHOICES.items():
        for o in c["options"]:
            yield {k: o}


def test_every_variant_renders_and_repeats_with_the_same_seed():
    for params in variants():
        params = {**params, "cycle": 8, "density": 0.2}
        a, b = run(scene(**params), 60), run(scene(**params), 60)
        assert np.array_equal(a, b), params
        assert a.max() > 100 and (a[20] != a[-1]).any(), params


def test_the_share_of_lit_leds_follows_the_setting():
    for params in ({}, {"rhythm": sparks.SETS}, {"rhythm": sparks.RANDOM_CLOCKS}, {"order": "rain drops", "spread": 0}):
        shares = []
        for density in (0.08, 0.4):
            px = run(scene(density=density, twinkle=0, **params), 300)[50:]
            shares.append((px > 0).mean())
        assert 0.03 < shares[0] < 0.13 and 0.25 < shares[1] < 0.5, (params, shares)


def test_never_side_by_side():
    for params in ({}, {"rhythm": sparks.SETS}, {"rhythm": sparks.GOLDEN_CLOCKS}):
        s = scene(born="never side by side", density=0.5, **params)
        px = run(s, 80)
        near = s.states["l1"][1].near
        for frame in px[10:]:
            lit = set(np.flatnonzero(frame > 0))
            assert not any(lit & set(near[i]) for i in lit), params


def test_no_led_jumps_from_dark_to_full():
    for params in ({}, {"order": "rain drops"}, {"born": "in flocks"}):
        px = run(scene(rise=3, fall=3, uneven=0, twinkle=0, density=0.3, **params), 200)
        assert np.abs(np.diff(px, axis=0)).max() < 40, params


def test_filling_and_dusk_grow_and_shrink():
    for order in ("fill up", "stars at dusk"):
        lit = (run(scene(order=order, cycle=20, density=0.4, twinkle=0), 200) > 0).sum(axis=1)
        assert lit[5] < lit[60] < lit[120] and lit[-1] < lit[120] * 0.3, (order, lit[::20])
    full = run(scene(order="fill up", cycle=20, twinkle=0), 125)[-1]
    assert (full > 0).mean() > 0.97


def test_follows_the_layer_below():
    item = layered.default_item("rings")
    item["layers"].append(layered.default_layer("sparks", "l2"))
    assert item["layers"][1]["blend"] == "over"
    item["layers"][1]["params"].update(follow=1, density=0.2)
    item["layers"][0]["base"] = 0.3
    s = layered.LayeredScene(item, LAYOUT, **NO_HA)
    run(s, 2)
    state = s.states["l2"][1]
    w = state._weights({"follow": 1.0}, "anywhere")
    b = state.below.max(axis=1)
    assert b.std() > 8 and w[b > np.median(b)].mean() > 1.5 * w[b <= np.median(b)].mean()


def test_a_jump_lights_a_handful_more():
    item = layered.default_item("sparks")
    value = [0.0]
    item["event"] = "throw"
    item["bind"] = {"event": {"sensor": {"entity": "sensor.x", "min": 0, "max": 1, "smooth": 0}}}
    kw = {**NO_HA, "source": lambda inp: (value[0], value[0])}
    quiet = layered.LayeredScene(item, LAYOUT, **NO_HA)
    s = layered.LayeredScene(item, LAYOUT, **kw)
    s.t0 = quiet.t0
    run(s, 100), run(quiet, 100)
    value[0] = 1.0
    a = [np.frombuffer(s.frame(s.t0 + 10 + k / 10), dtype=np.uint8) for k in range(8)]
    b = [np.frombuffer(quiet.frame(quiet.t0 + 10 + k / 10), dtype=np.uint8) for k in range(8)]
    assert (a[-1] > 0).sum() > (b[-1] > 0).sum()


def test_hidden_settings_name_real_choices():
    for p in sparks.PARAMS + list(sparks.CHOICES.values()):
        for cond in p.get("show", []):
            for k, values in cond.items():
                assert set(values) <= set(sparks.CHOICES[k]["options"]), p["label"]


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
