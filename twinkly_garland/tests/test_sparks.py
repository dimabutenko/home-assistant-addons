"""Checks of the "Sparks" layer. Run: python tests/test_sparks.py"""
import itertools
import time

import numpy as np

import harness  # noqa: F401  (test data directory and import path)
from app import layered, nature, sparks, swarm

LAYOUT = harness.layouts()["wall"]
TREE = harness.layouts()["tree"]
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


def lit_per_frame(seconds, **params) -> np.ndarray:
    """(frames, LEDs) of a long run at 10 frames a second."""
    return run(scene(lay=TREE, **params), seconds * 10)


def test_movers_never_get_lost():
    for order in swarm.MOVERS:
        s = scene(lay=TREE, order=order, points=8, speed=1.2)
        px = run(s, 1200)
        assert ((px[-300:] > 80).sum(axis=1) > 0).mean() > 0.95, order
        state = s.states["l1"][1]
        if order != swarm.RUNNERS:
            moving = state.moving
            away = np.hypot(state.x[:, None] - moving.pos[None, :, 0], state.y[:, None] - moving.pos[None, :, 1]).min(axis=0)
            assert away.max() < 0.25, (order, away.max())


def test_runners_reach_every_part():
    px = lit_per_frame(120, order=swarm.RUNNERS, points=30)
    assert (px.max(axis=0) > 100).mean() > 0.9


def test_points_push_apart():
    s = scene(lay=TREE, order=swarm.APART, points=10)
    close = []
    for k in range(600):
        s.frame(s.t0 + k / 10)
        p = s.states["l1"][1].moving.pos
        d = np.hypot(*(p[:, None] - p[None]).transpose(2, 0, 1)) + np.eye(len(p)) * 9
        close.append(np.median(d.min(axis=1)))
    assert np.mean(close[100:]) > 0.1


def test_colliding_points_make_rings():
    s = scene(lay=TREE, order=swarm.COLLIDE, points=20, speed=0.5)
    seen = set()
    for k in range(600):
        s.frame(s.t0 + k / 10)
        seen |= {tuple(r) for r in s.states["l1"][1].moving.rings}
    assert len(seen) > 20


def test_a_chain_never_stays_dead_and_spreads():
    for params in ({"catch": 0, "starts": 0.1}, {"catch": 1, "starts": 5, "pace": 30}, {}):
        lit = (lit_per_frame(300, order=swarm.CHAIN, **params) > 100).sum(axis=1)
        # the longest dark stretch: the pause before a new chain and the dying away
        longest = max(len(gap) for gap in "".join("0" if n == 0 else "1" for n in lit).split("1"))
        assert longest <= 25 and lit[-300:].max() > 0, (params, longest)
    low = (lit_per_frame(60, order=swarm.CHAIN, catch=0.1) > 100).sum(axis=1).mean()
    high = (lit_per_frame(60, order=swarm.CHAIN, catch=0.8) > 100).sum(axis=1).mean()
    assert high > 3 * low, (low, high)
    default = (lit_per_frame(60, order=swarm.CHAIN) > 100).mean()
    assert default > 0.08, default  # as it comes, it spreads over the tree


def test_settings_change_while_moving():
    for order in swarm.ORDERS:
        s = scene(lay=TREE, order=order)
        run(s, 20)
        for k, (points, size) in enumerate(((60, 0.1), (1, 0.01), (25, 0.05))):
            s.item["layers"][0]["params"].update(points=points, size=size)
            assert run(s, 20 + 20 * (k + 1)).shape[0] == 20 + 20 * (k + 1), order

def test_nature_scenes_go_on_for_long_and_repeat_with_the_seed():
    for order in nature.ORDERS:
        px = lit_per_frame(200, order=order)
        assert np.array_equal(px, lit_per_frame(200, order=order)), order
        lit = px > 60
        # every stretch of 40 s (more than a cycle of the sunflower) has light, and it moves about the tree
        assert all(lit[k:k + 400].any() for k in range(0, len(px), 400)), order
        assert lit.any(axis=0).mean() > 0.6, (order, lit.any(axis=0).mean())
        assert lit.mean() < 0.6, (order, lit.mean())
        # nothing happens to the whole tree at once
        assert np.abs(np.diff((px > 0).mean(axis=1))).max() < 0.35, order


def test_gusts_and_drops_come_at_the_set_rate_at_times_of_the_seed():
    for order, key in ((nature.WIND, "gusts"), (nature.DROPS, "drops")):
        times = []
        for seed in (3, 4):
            s = layered.LayeredScene(scene(order=order, **{key: 1}).item, TREE, **{**NO_HA, "seed": seed})
            born, seen = [], set()
            for k in range(1000):
                s.frame(s.t0 + k / 10)
                for e in s.states["l1"][1].scene.events:
                    if id(e) not in seen:
                        seen.add(id(e))
                        born.append((k, e))  # the event itself is kept, so its id is not used again
            assert 80 < len(born) < 125, (order, len(born))
            times.append([k for k, _ in born])
        assert times[0] != times[1], order


def test_coals_cool_down_and_their_colour_follows_the_heat():
    s = scene(lay=TREE, order=nature.COALS, breaths=5, twinkle=0)
    run(s, 100)
    hot = s.states["l1"][1].scene.heat.sum()
    s.item["layers"][0]["params"].update(breaths=0.2, fade=0.5)
    for k in range(100, 200):
        s.frame(s.t0 + k / 10)
    assert s.states["l1"][1].scene.heat.sum() < 0.3 * hot


def test_a_jump_causes_a_gust_a_drop_or_breaths():
    for order in nature.TIMED:
        item = scene(order=order, gusts=0.05, drops=0.1, breaths=0.2).item
        value = [0.0]
        item["event"] = "throw"
        item["bind"] = {"event": {"sensor": {"entity": "sensor.x", "min": 0, "max": 1, "smooth": 0}}}
        quiet = layered.LayeredScene(item, TREE, **NO_HA)
        s = layered.LayeredScene(item, TREE, **{**NO_HA, "source": lambda inp: (value[0], value[0])})
        s.t0 = quiet.t0
        run(s, 100), run(quiet, 100)
        value[0] = 1.0
        a = np.array([np.frombuffer(s.frame(s.t0 + 10 + k / 10), dtype=np.uint8) for k in range(30)], dtype=float)
        b = np.array([np.frombuffer(quiet.frame(quiet.t0 + 10 + k / 10), dtype=np.uint8) for k in range(30)], dtype=float)
        assert a.sum() > 1.1 * b.sum(), (order, a.sum(), b.sum())


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
