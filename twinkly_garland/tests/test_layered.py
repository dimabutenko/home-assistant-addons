"""Checks of the layered effects (the wizard): layers and sensors. Run: python tests/test_layered.py"""
import json
import random
import time
from types import SimpleNamespace

import numpy as np
from fastapi import HTTPException

import harness  # noqa: F401  (test data directory and import path)
from app import compose, device, formula, jumps, layered, rounds, sims
from app import ready, variations

LAYOUT = harness.layouts()["wall"]
NO_HA = {"source": lambda inp: (None, None), "history": lambda inp: [], "seed": 3}


def pixels(frame: bytes) -> np.ndarray:
    return np.frombuffer(frame, dtype=np.uint8).reshape(-1, 3).astype(float)


def run(scene, n=10, step=0.1) -> list:
    return [scene.frame(scene.t0 + k * step) for k in range(n)]


def sensor(**kw) -> dict:
    return {"entity": "sensor.x", "min": 0, "max": 100, "smooth": 0, "default": 0.5, **kw}


def test_blend_modes():
    rnd = np.random.default_rng(1)
    b, s = rnd.integers(0, 256, 200).astype(float), rnd.integers(0, 256, 200).astype(float)
    for mode in compose.BLENDS:
        want = {"normal": s, "add": np.minimum(255, b + s), "screen": 255 - (255 - b) * (255 - s) / 255,
                "multiply": b * s / 255, "max": np.maximum(b, s), "over": None}[mode]
        if want is not None:
            assert np.allclose(compose.blend_np(mode, b, s), want), mode


def test_over_and_base_brightness():
    below = np.array([[0.0, 0, 100], [0, 0, 100], [0, 0, 100]])
    top = np.array([[0.0, 0, 0], [255, 200, 0], [51, 0, 0]])
    assert np.allclose(compose.blend_np("over", below, top), [[0, 0, 100], [255, 200, 0], [51, 0, 80]])

    src = np.array([[0.0, 0, 0], [200, 100, 0], [2, 1, 0]])
    out = compose.even(src, 0.5, (0, 0, 200))
    assert np.allclose(out.max(axis=1), 255 * 0.5 ** 2.2)  # all alike, black and nearly black too
    assert np.allclose(out[1] / out[1].max(), [1, 0.5, 0]) and out[0].argmax() == 2  # the hue stays; black takes the fill
    assert not compose.even(np.zeros((1, 3)), 0.5, (0, 0, 0)).any()

    item = layered.default_item("glitter")
    assert item["layers"][0]["base"] == 0 and "l1.base" in layered.slots(item["layers"], "fixed")
    off = run(layered.LayeredScene(item, LAYOUT, **NO_HA))[-1]
    assert (pixels(off).max(axis=1) == 0).any()
    item["layers"][0]["base"] = 0.5
    on = pixels(run(layered.LayeredScene(item, LAYOUT, **NO_HA))[-1])
    assert (on.max(axis=1) > 0).all() and np.ptp(on.max(axis=1)) <= 1


def test_every_type_gives_a_moving_picture():
    for kind in layered.TYPES:
        for lay in harness.layouts().values():
            frames = run(layered.LayeredScene(layered.default_item(kind), lay, **NO_HA), 20)
            assert len(frames[0]) == 3 * len(lay) and max(max(f) for f in frames) > 100, kind  # a beat is dim between beats
            assert frames[5] != frames[-1], kind


def test_layers_opacity_and_mask():
    item = layered.default_item("flame")
    base = run(layered.LayeredScene(item, LAYOUT, **NO_HA))[-1]
    top = layered.default_layer("stripes", "l2")
    item["layers"].append({**top, "opacity": 0.0})
    assert run(layered.LayeredScene(item, LAYOUT, **NO_HA))[-1] == base
    item["layers"][1] = {**top, "blend": "add", "mask": {"type": "y", "from": 0.5, "to": 0.6, "invert": False}}
    out = run(layered.LayeredScene(item, LAYOUT, **NO_HA))[-1]
    low = np.array([p["y"] for p in LAYOUT]) < 0.4
    assert np.array_equal(pixels(out)[low], pixels(base)[low]) and not np.array_equal(pixels(out)[~low], pixels(base)[~low])


def test_sensor_drives_a_slider_and_the_colours():
    item = layered.default_item("rings")
    item["bind"] = {"brightness": {"sensor": sensor(), "from": 0.1, "to": 1.0},
                    "colors": {"sensor": sensor()}}
    item["colors"] = {"mode": "blend", "palettes": [["#ff0000", "#ff0000"], ["#0000ff", "#0000ff"]]}
    value = [0.0]
    scene = layered.LayeredScene(item, LAYOUT, source=lambda i: (value[0], None), history=lambda i: [])
    dark = pixels(run(scene)[-1])
    assert 0 < dark[:, 0].max() <= 30 and dark[:, 2].max() == 0
    value[0] = 100.0
    light = pixels(run(scene, 30)[-1])
    assert light[:, 2].max() > 200 and light[:, 0].max() == 0


def test_colour_steps():
    item = layered.default_item("stripes")
    item["colors"] = {"mode": "steps", "palettes": [["#ff0000", "#ff0000"], ["#00ff00", "#00ff00"], ["#0000ff", "#0000ff"]], "at": [0.3, 0.7]}
    item["bind"] = {"colors": {"sensor": sensor()}}
    value = [10.0]
    scene = layered.LayeredScene(item, LAYOUT, source=lambda i: (value[0], None), history=lambda i: [])
    for k, channel in enumerate((0, 1, 2)):
        value[0] = (10.0, 50.0, 90.0)[k]
        out = pixels([scene.frame(scene.t0 + 4 * k + j * 0.1) for j in range(30)][-1])
        assert out.sum(axis=0).argmax() == channel and sorted(out.max(axis=0))[1] == 0, channel


def test_update_keeps_the_balls_and_resizes_them():
    item = layered.default_item("balls")
    scene = layered.LayeredScene(item, LAYOUT, **NO_HA)
    run(scene)
    balls = scene.states["l1"][1].scene
    item["layers"][0]["params"].update(speed=1.2, count=15, radius=0.1)
    scene.apply(item)
    scene.frame(scene.t0 + 2.0)
    assert scene.states["l1"][1].scene is balls and len(balls.pos) == 15 == len(balls.col) == len(balls.vel)
    item["layers"][0]["params"]["count"] = 3
    scene.apply(item)
    scene.frame(scene.t0 + 2.1)
    assert len(balls.pos) == 3 and np.allclose(balls.rad, 0.1 * balls.jit)


def test_jump_event():
    item = layered.default_item("balls")
    item.update(event="throw", bind={"event": {"sensor": sensor()}})
    value = [0.0]
    scene = layered.LayeredScene(item, LAYOUT, source=lambda i: (value[0], None), history=lambda i: [], seed=3)
    run(scene, 100)
    value[0] = 100.0
    scene.frame(scene.t0 + 10.1)
    assert scene.kicks_seen == 1


def test_own_jump_actions():
    item = layered.default_item("wave")
    slot1, slot2 = "l1.opacity", "l1.base"
    item["bind"] = {slot1: {"sensor": sensor(entity="sensor.1"), "from": 1, "to": 1},
                    slot2: {"sensor": sensor(entity="sensor.2"), "from": 0, "to": 0}}
    frames = {}
    for action in (None, "ring", "flash"):
        if action:
            item["bind"][slot1]["jump"] = action
        value = {"sensor.1": 0.0, "sensor.2": 0.0}
        scene = layered.LayeredScene(item, LAYOUT, source=lambda i: (value[i["entity"]], None), history=lambda i: [], seed=3)
        for k in range(100):
            scene.frame(scene.t0 + k * 0.1)
        value["sensor.1"] = 100.0
        frames[action] = [scene.frame(scene.t0 + 10 + k * 0.1) for k in range(1, 40)]
        assert len(scene.jumps.rings) == 0, action  # a ring is gone after two seconds
    assert frames[None] != frames["ring"] != frames["flash"] != frames[None]
    assert frames["ring"][-1] == frames[None][-1]  # afterwards the picture is the same again

    colors = scene._colors(0.1)  # a sensor has a colour of the palette, its own colour wins
    given = scene._jump_color(slot1, colors)
    scene.item["bind"][slot1]["color"] = "#010203"
    assert np.array_equal(scene._jump_color(slot1, colors), [1, 2, 3]) and not np.array_equal(given, [1, 2, 3])
    item["bind"][slot1].update(color="#FF8000")
    item["bind"][slot2].update(jump="nonsense", color="red")
    item.update(event="ring")
    item["bind"]["event"] = {"sensor": sensor(entity="sensor.3"), "jump": "flash"}
    out = layered.clean(item)["bind"]
    assert out[slot1]["color"] == "#ff8000" and "jump" not in out[slot2] and "color" not in out[slot2] and "jump" not in out["event"]

    value = {"sensor.1": 0.0, "sensor.2": 0.0, "sensor.3": 0.0}
    scene = layered.LayeredScene(item, LAYOUT, source=lambda i: (value[i["entity"]], None), history=lambda i: [], seed=3)
    run(scene, 100)
    scene.fire(slot1)  # "test a jump"
    value["sensor.3"] = 100.0
    scene.frame(scene.t0 + 10.1)
    assert len(scene.jumps.rings) == 1  # the ring of the event sensor; the first one only flashes

    item["name"] = "Jumpy"
    saved = layered.save(item, None)["bind"][slot1]
    assert (saved["jump"], saved["color"]) == ("flash", "#ff8000")
    layered.delete("Jumpy")


def test_particles_and_simulations_follow_sliders_and_jumps():
    for kind in sims.TYPES:
        item = layered.default_item(kind)
        item["event"] = "throw"
        for end in ("min", "max"):  # the ends of every slider, also while the scene runs
            item["layers"][0]["params"] = {p["key"]: p[end] for p in layered.TYPES[kind]["params"]}
            scene = layered.LayeredScene(item, LAYOUT, **NO_HA)
            run(scene, 20)
            item["layers"][0]["params"] = {p["key"]: p["default"] for p in layered.TYPES[kind]["params"]}
            scene.apply(item)
            assert len(scene.frame(scene.t0 + 2.0)) == 3 * len(LAYOUT), kind
        item.update(bind={"event": {"sensor": sensor()}})
        value = [0.0]
        quiet, jumped = (layered.LayeredScene(item, LAYOUT, source=lambda i, v=v: (v[0], None), history=lambda i: [], seed=3)
                         for v in ([0.0], value))
        for k in range(100):
            quiet.frame(quiet.t0 + k * 0.1)
            jumped.frame(jumped.t0 + k * 0.1)
        value[0] = 100.0
        after = [(quiet.frame(quiet.t0 + 10 + k * 0.1), jumped.frame(jumped.t0 + 10 + k * 0.1)) for k in range(1, 8)]
        assert jumped.kicks_seen == 1 and any(a != b for a, b in after), kind


def test_snow_drifts_grow():
    scene = layered.LayeredScene(layered.default_item("snow"), LAYOUT, **NO_HA)
    run(scene, 600, 0.2)
    assert 0.05 < scene.states["l1"][1].pile.mean() <= sims.Snow.PILE_MAX


def test_ready_effects():
    path = layered._path()
    before = path.read_bytes() if path.exists() else None
    path.unlink(missing_ok=True)
    layered._write([layered.default_item("rings", "Rain")], [])
    added = layered.seed_ready()
    assert len(added) == len(layered.TYPES) - 1 + len(ready.EFFECTS) and "Rain" not in added
    assert layered.get("Kaleidoscope")["shape"] == "any" and "Neon snow" in added
    layered.delete("Tunnel")
    assert layered.seed_ready() == [] and "Tunnel" not in layered.names()  # offered once
    path.write_bytes(before) if before else path.unlink()


def test_two_layer_effects():
    names = [e["item"]["name"] for e in ready.EFFECTS]
    assert len(set(names)) == len(names) == 35 and len({e["key"] for e in ready.EFFECTS}) == 35
    assert not set(names) & {t["title"] for t in layered.TYPES.values()}
    for e in ready.EFFECTS:
        item, got = e["item"], layered.clean(e["item"])
        name = item["name"]
        assert set(got["bind"]) == set(item["bind"]) and got["bind"], name  # nothing is dropped or changed silently
        for slot, b in item["bind"].items():
            assert got["bind"][slot].get("from") == b.get("from") and got["bind"][slot].get("to") == b.get("to"), (name, slot)
        for given, kept in zip(item["layers"], got["layers"]):
            assert all(kept["params"][k] == v for k, v in given["params"].items()), (name, given["params"])
        if e in ready.EFFECTS[:23]:  # the sketches of part B also have single layers and noise with a floor of its own
            assert got["layers"][0]["base"] > 0 and got["layers"][1]["blend"] == "over", name
        for value in (0.0, 1.0):
            sc = layered.LayeredScene(got, LAYOUT, source=lambda i: (i["min"] + value * (i["max"] - i["min"]), None),
                                      history=lambda i: [], seed=3)
            frames = np.array([list(sc.frame(sc.t0 + k / 10)) for k in range(100)]).reshape(100, -1, 3).astype(int)
            assert (frames.max(axis=2) > 0).all(), name  # a base never goes black
            assert np.abs(np.diff(frames, axis=0)).max() > 0, name


def test_trail_stays():
    for kind in ("kaleidoscope", "mandala", "tunnel"):
        scene = layered.LayeredScene(layered.default_item(kind), LAYOUT, **NO_HA)
        frames = [scene.frame(scene.t0 + k / 12) for k in range(48)]
        assert any(frames[-1]) and frames[-1] != frames[-2], kind
        assert ("prev(" in layered.PATTERNS[kind]["code"]) == (kind != "tunnel")


def test_save_keeps_the_sensor_in_the_effect():
    item = layered.default_item("rings", "One")
    item["bind"] = {"l1.speed": {"sensor": sensor(), "from": 0.2, "to": 9}, "brightness": {"sensor": sensor(), "from": 0.3, "to": 1}}
    out = layered.save(item, None)
    assert out["bind"]["l1.speed"]["to"] == 2 and layered.stored()[0]["bind"]["brightness"]["sensor"]["entity"] == sensor()["entity"]
    # each binding has its own settings: changing one leaves the other
    out["bind"]["brightness"]["sensor"]["max"] = 200
    out = layered.save(out, "One")
    assert out["bind"]["brightness"]["sensor"]["max"] == 200 and out["bind"]["l1.speed"]["sensor"]["max"] != 200
    for bad in ({**out, "name": ""}, out):  # no name; a name that is taken
        try:
            layered.save(bad, None)
            raise AssertionError("saved")
        except ValueError:
            pass
    layered.delete("One")
    assert layered.load() == []


def test_api_and_play():
    """Save through the API, the effect list of the light and the play path with a fake stream instead of a garland."""
    from app import device, live, main

    item = layered.default_item("spiral", "Wizard spiral")
    item["bind"] = {"l1.twist": {"sensor": sensor(entity="sensor.y"), "from": 0, "to": 2}}
    saved = main.api_wizard_save(main.WizardSave(item=item))["item"]
    assert saved["bind"]["l1.twist"]["sensor"]["entity"] == "sensor.y"
    assert "live:Wizard spiral" in main._BridgeGlue().effect_names({"name": "Balcony"})

    started = []

    class Stream:
        def __init__(self, dev, scene, name, fps, in_round=False):
            self.scene, self.name, self.fps = scene, name, fps
            started.append(self)

        def start(self):
            assert len(self.scene.frame()) == 3 * len(LAYOUT)

    real_devices = main.devices
    real = live.LiveStream, device.render_layout, main.find_device
    live.LiveStream, device.render_layout = Stream, lambda dev, mapping="plane": LAYOUT
    main.find_device = lambda n: {"name": n, "host": "test"}
    try:
        assert main.start_live("Wizard spiral", ["Balcony"])[0]["live"] == "Wizard spiral"
        assert saved["shape"] == "any"
        out = main.start_random(["Balcony"], None, False)  # the pool is the wizard effect
        assert out[0]["live"] == "Wizard spiral"
        start = main.api_wizard_preview_start(main.WizardItem(device="Balcony", item=saved))
        main.api_wizard_preview_update(start["id"], saved)
        assert main.api_live_preview_frame(start["id"])["frame"]
        try:
            main.api_live_next()
            raise AssertionError("next without a playing garland")
        except HTTPException as exc:
            assert exc.status_code == 409
        second = main.api_wizard_save(main.WizardSave(item=layered.default_item("rings", "Wizard rings")))["item"]["name"]
        main.devices = lambda: [{"name": "Balcony", "host": "test"}]
        device.live_hosts["test"] = running = SimpleNamespace(name="Wizard spiral", in_round=True, started=time.time(), fps=12,
                                                              thread=SimpleNamespace(is_alive=lambda: True),
                                                              dev={"name": "Balcony"})
        try:
            assert main.api_live_next()[0]["live"] == second and started[-1].name == second
        finally:
            device.live_hosts.pop("test")
            main.devices = real_devices
        main.api_wizard_delete(second)
        clips = main.api_wizard_clips(main.WizardClips(device="Balcony", items=[saved] + variations.variations(saved, 2, seed=1)))
        assert len(clips["clips"]) == 3 and isinstance(clips["clips"][0], str)
    finally:
        live.LiveStream, device.render_layout, main.find_device = real
    main.api_wizard_delete("Wizard spiral")
    assert layered.names() == []


def test_colour_shift():
    item = layered.default_item("rings")
    base = run(layered.LayeredScene(item, LAYOUT, **NO_HA))[-1]
    old = json.loads(json.dumps(item))
    del old["layers"][0]["params"]["shift"]  # saved by 0.33.0
    assert run(layered.LayeredScene(old, LAYOUT, **NO_HA))[-1] == base
    item["layers"][0]["params"]["shift"] = 1.0  # a whole turn
    assert run(layered.LayeredScene(item, LAYOUT, **NO_HA))[-1] == base
    item["layers"][0]["params"]["shift"] = 0.33
    assert run(layered.LayeredScene(item, LAYOUT, **NO_HA))[-1] != base
    turned = layered._turned(layered._palette_of(["#ff0000", "#ffffff"]), 1 / 3)
    assert np.allclose(turned.lut[0], (0, 255, 0)) and np.allclose(turned.lut[-1], (255, 255, 255))
    assert all(("shift" in [p["key"] for p in t["params"]]) == (t["kind"] == "pattern") for t in layered.TYPES.values())
    assert all(v["layers"][0]["params"]["shift"] == 0.33 for v in variations.variations(item, 3, seed=1))


def test_brighten_push_and_jump_only():
    item = layered.default_item("rings")
    value = {"sensor.j": 0.0}

    def jumped(it):
        value["sensor.j"] = 0.0
        scene = layered.LayeredScene(it, LAYOUT, source=lambda i: (value[i["entity"]], None), history=lambda i: [], seed=3)
        for k in range(100):
            scene.frame(scene.t0 + k * 0.1)
        value["sensor.j"] = 100.0
        return scene, pixels(scene.frame(scene.t0 + 10))

    quiet = jumped(item)[1]
    item["bind"] = {"jump1": {"sensor": sensor(entity="sensor.j"), "jump": "brighten"}}
    bright = jumped(item)[1].astype(int)
    assert (bright >= quiet).all() and bright.sum() > quiet.sum() and bright[quiet.max(axis=1) == 0].max(initial=0) <= 3  # dark stays dark
    assert bright.max() <= 255 * 0.9 + 1  # within the brightness of the effect
    item.update(bind={"event": {"sensor": sensor(entity="sensor.j")}}, event="brighten")
    assert np.array_equal(jumped(item)[1], bright)

    item.update(event="none", bind={"jump1": {"sensor": sensor(entity="sensor.j"), "jump": "push", "push": "l1.width", "push_to": 9}})
    out = layered.clean(item)["bind"]["jump1"]
    assert (out["push"], out["push_to"]) == ("l1.width", 1)
    scene, pushed = jumped(item)
    assert not np.array_equal(pushed, quiet) and scene._value("l1.width", 0.6) > 0.8
    for k in range(1, 150):
        scene.frame(scene.t0 + 10 + k * 0.1)
    assert scene._value("l1.width", 0.6) == 0.6  # glided back

    # no two sensors on one slider
    item["bind"]["l1.width"] = {"sensor": sensor(), "from": 0.2, "to": 1}
    assert layered.clean(item)["bind"]["jump1"]["push"] == ""
    item["bind"]["l1.width"].update(jump="push", push="l1.width", push_to=1)  # its own slider may be pushed
    assert layered.clean(item)["bind"]["l1.width"]["push"] == "l1.width"
    del item["bind"]["l1.width"]
    item["bind"]["jump2"] = {"sensor": sensor(), "jump": "push", "push": "l1.width", "push_to": 0.2}
    assert layered.clean(item)["bind"]["jump2"]["push"] == ""
    item["bind"]["jump2"].pop("jump")
    assert layered.clean(item)["bind"]["jump2"]["jump"] == "ring"

    item["name"] = "Pushed"
    saved = layered.save(item, None)["bind"]["jump1"]
    assert (saved["jump"], saved["push"], saved["push_to"]) == ("push", "l1.width", 1) and saved["sensor"]["entity"]
    layered.delete("Pushed")


def one(kind, lay, **params):
    item = layered.default_item(kind)
    item["layers"][0]["params"].update(params)
    return layered.LayeredScene(item, lay, **NO_HA)


def test_candy_wave_and_round_the_tree():
    # pairs of LEDs at the two edges of the strip: u = 0 and u = 1, the two sides of the seam round a tree
    edges = [{"x": x, "y": k / 40, "z": 0} for k in range(41) for x in (-0.8, 0.8)]
    for kind, params in (("candy", {}), ("candy", {"wave": 0.7}), ("candy", {"colours": 3, "wave": 0.4}), ("wave", {})):
        px = pixels(one(kind, edges, around=2, **params).frame(1.0))
        assert np.abs(px[0::2] - px[1::2]).max() <= 2 and px.std() > 10, (kind, params)
    base = one("candy", LAYOUT).frame(1.0)
    assert one("candy", LAYOUT, wave=0.6).frame(1.0) != base
    item = layered.default_item("candy")
    item["colors"]["palettes"] = [["#ff0000", "#00ff00", "#ffffff"]]
    item["layers"][0]["params"]["colours"] = 3
    px = pixels(layered.LayeredScene(item, LAYOUT, **NO_HA).frame(1.0))
    for rgb in ((255, 0, 0), (0, 255, 0), (255, 255, 255)):
        assert (np.abs(px - rgb).max(axis=1) < 30).sum() > len(px) / 10, rgb


def test_helix_strands_rungs_and_glow():
    base = pixels(one("helix", LAYOUT).frame(1.0))
    three = pixels(one("helix", LAYOUT, strands=3).frame(1.0))
    rungs = pixels(one("helix", LAYOUT, rungs=1).frame(1.0))
    glow = pixels(one("helix", LAYOUT, glow=0.4).frame(1.0))
    assert not np.array_equal(three, base)
    assert (rungs.min(axis=1) > 150).sum() > (base.min(axis=1) > 150).sum()  # white bars
    dark = base.max(axis=1) < 5
    assert dark.any() and (glow[dark].max(axis=1) > 20).all()
    item = layered.default_item("helix")
    item["layers"][0]["params"].update(strands=3, rungs=0.5, glow=0.2)
    assert all(v["layers"][0]["params"][k] == item["layers"][0]["params"][k]
               for v in variations.variations(item, 3, seed=1) for k in ("strands", "rungs", "glow"))


def test_mandala_inner_flower_and_size():
    base = one("mandala", LAYOUT).frame(1.0)
    for params in ({"core": 0}, {"size": 1.4}):
        assert one("mandala", LAYOUT, **params).frame(1.0) != base, params
    a, b = one("mandala", LAYOUT), one("mandala", LAYOUT, inner=0.5)
    assert run(a)[-1] != run(b)[-1]  # the inner flower has run further

def test_burst_and_comet():
    for action in ("burst", "comet"):
        item = layered.default_item("wave")
        item["brightness"] = 0.5
        item["bind"] = {"jump1": {"sensor": sensor(), "jump": action, "color": "#ffffff"}}
        scene = layered.LayeredScene(item, LAYOUT, **NO_HA)
        calm = layered.LayeredScene(item, LAYOUT, **NO_HA)
        for s in (scene, calm):
            run(s, 3)
        scene.fire("jump1")
        a, b = pixels(scene.frame(scene.last + 0.1)), pixels(calm.frame(calm.last + 0.1))
        assert (a.astype(int) - b).max() > 20 and a.max() <= 128, action  # within the brightness
        for k in range(60):
            a, b = scene.frame(scene.last + 0.1), calm.frame(calm.last + 0.1)
        assert np.abs(pixels(a) - pixels(b)).max() <= 2, action  # it is over
        item = {**layered.default_item("wave"), "event": action, "bind": {"event": {"sensor": sensor()}}}
        assert layered.clean(item)["event"] == action


def test_shooting_stars_fall_each_its_own_way():
    flying = jumps.Jumps(LAYOUT, seed=1)
    for _ in range(20):
        flying.shoot(np.array([255.0, 255, 255]))
    _x, _y, dx, dy, speed, path, _age, _color = map(np.array, zip(*flying.comets))
    assert (dy < 0).all() and (dx > 0).any() and (dx < 0).any()  # downwards, to both sides
    assert len(set(np.round(dx, 3))) > 10 and speed.max() > 1.5 * speed.min()
    out = np.zeros((len(LAYOUT), 3))
    for _ in range(int(path.max() / speed.min() / 0.1) + 2):
        flying.paint(out, 0.1, 1.0)
    assert out.max() > 0 and not flying.comets


def test_removed_kinds():
    keep = layered.default_item("wave", "Keep")
    old = {**layered.default_item("wave", "Old"), "layers": [{"id": "l1", "type": "bars"}]}
    mixed = layered.default_item("wave", "Mixed")
    mixed["layers"].append({"id": "l2", "type": "bars"})
    layered._write([keep, old, mixed], ["bars"])
    assert layered.drop_removed() == ["Old", "Mixed"]
    assert [(i["name"], len(i["layers"])) for i in layered.load()] == [("Keep", 1), ("Mixed", 1)]
    assert layered._path().with_name("wizard.json.before-0.42").exists()
    assert layered.drop_removed() == []
    layered._write([], [])


def test_removed_readings():
    keep = layered.default_item("wave", "Keep")
    only = {**layered.default_item("wave", "Only"), "layers": [{"id": "l1", "type": "readings"}]}
    mixed = layered.default_item("wave", "Mixed")
    mixed["layers"].append({"id": "l2", "type": "readings", "readings": [{"id": "r1"}]})
    mixed["bind"] = {"l1.speed": {"sensor": sensor(), "from": 1, "to": 2},
                     "l2.r1": {"sensor": sensor(), "from": 0, "to": 1},
                     "jump1": {"sensor": sensor(), "jump": "push", "push": "l2.r1", "push_to": 1}}
    layered._write([keep, only, mixed], ["readings"])
    before = layered._path().read_bytes()
    assert layered.drop_removed() == ["Only", "Mixed"]
    items = layered.stored()
    assert items[0] == keep and [i["name"] for i in items] == ["Keep", "Mixed"] and layered._read()["seeded"] == ["readings"]
    assert [ly["id"] for ly in items[1]["layers"]] == ["l1"] and set(items[1]["bind"]) == {"l1.speed", "jump1"}
    assert items[1]["bind"]["jump1"]["push"] == "" and len(layered.load()) == 2
    assert layered._path().with_name("wizard.json.before-0.63").read_bytes() == before
    after = layered._path().read_bytes()
    assert layered.drop_removed() == [] and layered._path().read_bytes() == after  # safe to repeat
    layered._write([], [])


def test_mapping_migration():
    old = layered.default_item("wave", "Old")
    old["layers"] = [{k: v for k, v in ly.items() if k != "mapping"} for ly in old["layers"]]
    old["layers"].append({"id": "l2", "type": "twinkle"})
    old["mapping"] = "wrap"
    new = layered.default_item("wave", "New")
    new["layers"][0]["mapping"] = "apex"
    assert [ly["mapping"] for ly in layered.clean(old)["layers"]] == ["wrap", "wrap"]  # also without the migration
    assert "mapping" not in layered.clean(old)
    layered._write([old, new], ["wave"])
    assert layered.migrate_mapping() == ["Old"]
    items = layered.stored()
    assert [ly["mapping"] for ly in items[0]["layers"]] == ["wrap", "wrap"] and "mapping" not in items[0]
    assert items[1] == new and layered._read()["seeded"] == ["wave"]
    backup = layered._path().with_name("wizard.json.before-0.49")
    assert json.loads(backup.read_text())["items"][0]["mapping"] == "wrap"
    before = layered._path().read_bytes()
    assert layered.migrate_mapping() == [] and layered._path().read_bytes() == before  # safe to repeat

    ripple, own = layered.default_item("ripple", "Round"), layered.default_item("radar", "Own")
    ripple["layers"][0]["params"]["cy"], own["layers"][0]["params"]["cy"] = 0.4, 0.25
    layered._write([ripple, own], [])
    assert layered.migrate_centre() == ["Round"]
    assert [i["layers"][0]["params"]["cy"] for i in layered.stored()] == [0.5, 0.25]
    assert layered._path().with_name("wizard.json.before-0.58").exists()
    layered.save({**ripple, "name": "Round"}, "Round")  # 0.4 set afterwards is the user's choice
    assert layered.migrate_centre() == [] and layered.stored()[0]["layers"][0]["params"]["cy"] == 0.4
    layered._write([], [])


def test_mapping_per_layer():
    tree = device.Layout(LAYOUT)
    tree.back = []
    item = layered.default_item("stripes")
    item["layers"].append(layered.default_layer("rings", "l2"))

    def frames(base, top):
        item["layers"][0]["mapping"], item["layers"][1]["mapping"] = base, top
        return run(layered.LayeredScene(item, tree, **NO_HA))

    assert frames("wrap", "apex") != frames("wrap", "wrap") != frames("apex", "apex")
    assert frames("wrap", "apex") != frames("plane", "apex")
    # a wall has nothing to lay out: every mapping is the picture as it is
    wall = run(layered.LayeredScene(item, LAYOUT, **NO_HA))
    item["layers"][0]["mapping"] = "plane"
    item["layers"][1]["mapping"] = "plane"
    assert run(layered.LayeredScene(item, LAYOUT, **NO_HA)) == wall
    # a new mapping while the scene runs takes effect, the other layer keeps its state
    scene = layered.LayeredScene(item, tree, **NO_HA)
    scene.frame(1.0)
    kept, changed = scene.states["l1"][1], scene.states["l2"][1]
    item["layers"][1]["mapping"] = "cone"
    scene.apply(item)
    scene.frame(1.1)
    assert scene.states["l1"][1] is kept and scene.states["l2"][1] is not changed


def test_colour_per_arm_and_beat():
    for kind, key in (("spiral", "per_arm"), ("pulse", "beats")):
        a, b = one(kind, LAYOUT), one(kind, LAYOUT, **{key: 1})
        assert run(a, 40)[-1] != run(b, 40)[-1], kind


def test_next_effect():
    scenes = [{"name": n} for n in ("A", "B", "C")]
    shapes, running = {"wall": "wall", "tree": "tree"}, {"wall": "A", "tree": "B"}
    for seed in range(10):
        out = rounds.plan(scenes, shapes, running, [], rng=random.Random(seed), skip={"A", "B"})
        assert [g["scene"] for g in out["groups"]] == ["C", "C"]
    out = rounds.plan(scenes[:2], {"wall": "wall"}, {"wall": "A"}, [], skip={"A", "B"})
    assert out["groups"][0]["scene"] == "B"  # everything is shown: still another one than its own


def test_origin_of_the_saved_effects():
    path = device.DATA_DIR / "wizard.json"
    old = [layered.clean(layered.default_item("flame", n)) for n in ("Flame", "Neon snow", "Mine")]
    path.write_text(json.dumps({"schema": layered.SCHEMA, "items": old, "seeded": []}))
    before = path.read_bytes()
    assert layered.migrate_origin() == ["Flame", "Neon snow", "Mine"]
    assert (device.DATA_DIR / "wizard.json.before-1.2").read_bytes() == before
    after = path.read_bytes()
    assert layered.migrate_origin() == [] and path.read_bytes() == after  # safe to repeat
    assert [i["origin"] for i in layered.load()] == ["addon", "addon", "user"]
    # an effect of the add-on cannot be saved over, neither as it is named nor renamed; a copy is the user's
    for item, orig in (({**layered.get("Flame"), "brightness": 0.5}, "Flame"), ({**layered.get("Flame"), "name": "Fire"}, "Flame"),
                       ({**layered.get("Mine"), "name": "Flame"}, "Mine"), (layered.get("Flame"), None)):
        try:
            layered.save(item, orig)
            raise AssertionError((item["name"], orig))
        except ValueError:
            pass
    assert path.read_bytes() == after
    assert layered.save({**layered.get("Flame"), "name": "Flame copy"}, None)["origin"] == "user"
    assert layered.save({**layered.get("Mine"), "brightness": 0.5}, "Mine")["origin"] == "user"
    # the add-on's own change still applies, and such an effect can be deleted
    layered.rename_palette(layered.get("Flame")["colors"]["palettes"][0], "other")
    assert layered.get("Flame")["colors"]["palettes"] == ["other"]
    layered.delete("Flame")
    assert layered.get("Flame") is None
    names = layered.names()
    templates = layered.templates()
    assert [t["name"] for t in templates] == [t["title"] for t in layered.TYPES.values()]
    assert all(t["origin"] == "template" and not t["bind"] and len(t["layers"]) == 1 for t in templates)
    assert layered.names() == names  # templates are not stored


def test_balls_become_the_addons_once():
    path, copy = device.DATA_DIR / "wizard.json", device.DATA_DIR / "wizard.json.before-1.3"
    copy.unlink(missing_ok=True)
    old = [{**layered.clean(layered.default_item("balls", n)), "origin": "user"} for n in ("Falling balls", "Billiard balls", "Mine")]
    path.write_text(json.dumps({"schema": layered.SCHEMA, "items": old, "seeded": ["x"]}))
    before = path.read_bytes()
    assert layered.migrate_balls() == ["Falling balls", "Billiard balls"]
    assert copy.read_bytes() == before
    got = json.loads(path.read_text())
    assert [i["origin"] for i in got["items"]] == ["addon", "addon", "user"] and got["seeded"] == ["x", layered.BALLS_DONE]
    assert [{**i, "origin": "user"} for i in got["items"]] == old  # nothing else changes
    after = path.read_bytes()
    assert layered.migrate_balls() == [] and path.read_bytes() == after and copy.read_bytes() == before
    # one the user saves under such a name later stays theirs
    layered.delete("Falling balls")
    layered.save(layered.default_item("balls", "Falling balls"), None)
    assert layered.migrate_balls() == [] and layered.get("Falling balls")["origin"] == "user"


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
