"""Checks of the random variants (app/variations.py). Run: python tests/test_variations.py"""
import numpy as np

import harness  # noqa: F401  (test data directory and import path)
from app import device, layered, ready, variations

LAYOUT = device.Layout(harness.layouts()["wall"])
SPEEDS = variations.RATES + variations.TIMES


def sensor(**kw) -> dict:
    return {"entity": "sensor.x", "min": 0, "max": 100, "smooth": 0, "default": 0.5, **kw}


def effect() -> dict:
    """A calm wave under sparks with their own colours; a sensor drives the share of sparks."""
    item = layered.clean(ready.EFFECTS[0]["item"])
    assert [ly["type"] for ly in item["layers"]] == ["wave", "sparks"] and "l2.density" in item["bind"]
    return item


def make(item, **kw) -> list:
    out = variations.variations(item, 3, seed=5, layout=LAYOUT, **kw)
    assert len(out) == 3
    for v in out:
        assert layered.clean(v) == v
    return out


def test_every_level_changes_only_what_it_lists():
    item = effect()
    for level in variations.LEVELS:
        out = make(item, level=level)
        assert any(v != item for v in out), level
        for v in out:
            assert v["name"] == item["name"] and v["bind"] == item["bind"] and v["brightness"] == item["brightness"], level
            a, b = v["layers"], item["layers"]
            assert [ly["id"] for ly in a] == [ly["id"] for ly in b], level
            assert a[1]["type"] == "sparks" and a[1]["params"]["density"] == b[1]["params"]["density"], level  # its sensor
            for new, old in zip(a, b):
                if level != "new":
                    assert new["type"] == old["type"] and new["mask"] == old["mask"], level
                if level == "tweak":
                    assert all(new[k] == old[k] for k in ("blend", "opacity", "base", "mapping")), level
                    assert all(new["params"][k] == old["params"][k] for k in layered.TYPES[old["type"]]["choices"])
                for p in layered.TYPES[old["type"]]["params"]:
                    if new["type"] == old["type"] and (p.get("extra") or p is layered.SHIFT
                                                       or not variations._acts(p, new["params"])):
                        assert new["params"][p["key"]] == old["params"][p["key"]], (level, p["key"])


def test_the_same_seed_gives_the_same_result():
    item = effect()
    for level in variations.LEVELS:
        assert make(item, level=level) == make(item, level=level), level


def test_locks():
    item = effect()
    for level in variations.LEVELS:
        for v in make(item, level=level, locks=["colors"]):
            assert v["colors"] == item["colors"], level
            assert [ly["palette"] for ly in v["layers"]] == [ly["palette"] for ly in item["layers"]], level
        for v in make(item, level=level, locks=["speed"]):
            for new, old in zip(v["layers"], item["layers"]):
                assert all(new["params"][k] == old["params"][k] for k in SPEEDS if k in new["params"] and k in old["params"])
        for n, lid in enumerate(("l1", "l2")):
            assert all(v["layers"][n] == item["layers"][n] for v in make(item, level=level, locks=[lid])), (level, lid)
        assert all(v["colors"] == item["colors"] for v in make(item, level=level, locks=["l1"])), level  # l1 shows them


def test_new_builds_a_base_and_a_top():
    item = layered.default_item("rings")
    out = make(item, level="new")
    for v in out:
        base, top = v["layers"]
        assert base["type"] in variations.CALM_BASES and base["base"] > 0
        assert top["type"] == "sparks" or top["type"] in variations.LIVELY_TOPS
        assert top["palette"] is not None and top["blend"] in ("over", "screen", "add", "max")
    assert len({v["layers"][0]["type"] for v in out} | {v["layers"][1]["type"] for v in out}) > 1
    item["bind"] = {"l1.speed": {"sensor": sensor(), "from": 0.2, "to": 0.6}}
    for v in make(item, level="new"):
        kept = {ly["id"]: ly["type"] for ly in v["layers"]}
        assert kept["l1"] == "rings" and v["bind"] == layered.clean(item)["bind"] and len(v["layers"]) == 2
        assert v["layers"][0]["type"] in variations.CALM_BASES  # rings are no calm base: they stay as the top of a new one


def test_a_bound_setting_keeps_acting():
    item = effect()
    for v in variations.variations(item, 6, level="new", seed=2, layout=LAYOUT):
        density = next(p for p in layered.TYPES["sparks"]["params"] if p["key"] == "density")
        assert variations._acts(density, v["layers"][1]["params"])


def test_the_filter_drops_bad_clips():
    rnd = np.random.default_rng(1)
    moving = np.stack([np.roll(rnd.integers(0, 200, (50, 1)) * [1, 0, 0], k, axis=0) for k in range(20)]).astype(np.float32)
    assert variations.faults(moving) == []
    assert "black" in variations.faults(moving * 0.05)
    assert "glaring" in variations.faults(np.clip(moving * 0 + 250, 0, 255))
    flashing = moving.copy()
    flashing[::2] = 0
    assert "flashing" in variations.faults(flashing)
    assert variations.faults(np.repeat(moving[:1], 20, axis=0)) == ["still"]
    assert variations.faults(moving, base=moving.copy()) == ["hidden top"]


def test_bad_requests():
    for kw in ({"level": "wild"}, {"locks": ["l9"]}):
        try:
            variations.variations(effect(), 2, **kw)
            raise AssertionError(kw)
        except ValueError:
            pass


def test_thinned_tree():
    lay = device.Layout(harness.layouts()["tree"] * 4)
    lay.back = list(range(0, len(lay), 2))
    lay.shade = [0.5] * len(lay)
    out = variations._thinned(lay)
    assert len(out) == len(out.shade) and len(out) < len(lay) and max(out.back) < len(out)
    assert len(variations.variations(effect(), 2, seed=1, layout=lay)) == 2


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
