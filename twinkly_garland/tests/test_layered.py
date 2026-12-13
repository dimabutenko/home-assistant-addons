"""Checks of the layered effects (the wizard): layers, sensors, channels behind the scenes. Run: python tests/test_layered.py"""
import json
import random
import time
from types import SimpleNamespace

import numpy as np
from fastapi import HTTPException

import harness  # noqa: F401  (test data directory and import path)
from app import channels, compose, formula, layered, readings, rounds, sims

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
                "multiply": b * s / 255, "max": np.maximum(b, s)}[mode]
        assert np.allclose(compose.blend_np(mode, b, s), want), mode


def test_every_type_gives_a_moving_picture():
    for kind in layered.TYPES:
        for lay in harness.layouts().values():
            frames = run(layered.LayeredScene(layered.default_item(kind), lay, **NO_HA), 20)
            assert len(frames[0]) == 3 * len(lay) and max(max(f) for f in frames) > 100, kind  # a beat is dim between beats
            assert frames[5] != frames[-1], kind


def test_readings():
    lay = harness.layouts()["wall"]
    x = np.array([p["x"] for p in lay])
    y = np.array([p["y"] for p in lay])
    left = x < x.min() + (x.max() - x.min()) / 3
    for look in readings.LOOKS:
        item = layered.default_item("readings")
        item["layers"][0]["params"]["look"] = look
        item["bind"] = {"l1.r1": {"sensor": sensor(), "from": 0, "to": 1}}
        value = [0.0]
        out = []
        for value[0] in (0.0, 100.0):
            scene = layered.LayeredScene(item, lay, source=lambda i: (value[0], None), history=lambda i: [], seed=3)
            out.append(sum(pixels(f) for f in run(scene, 30)) / 30)
        assert out[1].sum() > out[0].sum(), look
        if look == "towers":  # only the first column follows the sensor, and it grows upwards
            assert np.array_equal(out[0][~left], out[1][~left])
            high = left & (y > y.min() + (y.max() - y.min()) * 0.7)
            assert out[1][high].sum() > out[0][high].sum() + 100
    item["layers"][0]["readings"] = item["layers"][0]["readings"][1:]
    assert "l1.r1" not in layered.clean(item)["bind"]  # a removed reading takes its sensor along
    for bad in ([{"id": "size"}], [{"id": "r1"}, {"id": "r1"}], [{"id": f"r{k}"} for k in range(9)]):
        item["layers"][0]["readings"] = bad
        try:
            layered.clean(item)
        except ValueError:
            continue
        raise AssertionError(bad)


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
    item = layered.default_item("readings")
    item["bind"] = {f"l1.r{k}": {"sensor": sensor(entity=f"sensor.{k}"), "from": 0, "to": 1} for k in (1, 2)}
    frames = {}
    for action in (None, "ring", "flash"):
        if action:
            item["bind"]["l1.r1"]["jump"] = action
        value = {"sensor.1": 0.0, "sensor.2": 0.0}
        scene = layered.LayeredScene(item, LAYOUT, source=lambda i: (value[i["entity"]], None), history=lambda i: [], seed=3)
        for k in range(100):
            scene.frame(scene.t0 + k * 0.1)
        value["sensor.1"] = 100.0
        frames[action] = [scene.frame(scene.t0 + 10 + k * 0.1) for k in range(1, 40)]
        assert len(scene.jumps.rings) == 0, action  # a ring is gone after two seconds
    assert frames[None] != frames["ring"] != frames["flash"] != frames[None]
    assert frames["ring"][-1] == frames[None][-1]  # afterwards the picture is the same again

    colors = scene._colors(0.1)  # the colour of a reading is the one it has in the picture, an own colour wins
    lut = np.array(colors.lut)
    assert np.array_equal(scene._jump_color("l1.r1", colors), lut[int(0.35 * 255 + 0.5)])
    item["bind"]["l1.r1"].update(color="#FF8000")
    item["bind"]["l1.r2"].update(jump="nonsense", color="red")
    item.update(event="ring")
    item["bind"]["event"] = {"sensor": sensor(entity="sensor.3"), "jump": "flash"}
    out = layered.clean(item)["bind"]
    assert out["l1.r1"]["color"] == "#ff8000" and "jump" not in out["l1.r2"] and "color" not in out["l1.r2"] and "jump" not in out["event"]

    value = {"sensor.1": 0.0, "sensor.2": 0.0, "sensor.3": 0.0}
    scene = layered.LayeredScene(item, LAYOUT, source=lambda i: (value[i["entity"]], None), history=lambda i: [], seed=3)
    run(scene, 100)
    scene.fire("l1.r1")  # "test a jump"
    value["sensor.3"] = 100.0
    scene.frame(scene.t0 + 10.1)
    assert len(scene.jumps.rings) == 1  # the ring of the event sensor; r1 only flashes

    item["name"] = "Jumpy"
    saved = layered.save(item, None, {})["item"]["bind"]["l1.r1"]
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
    added = layered.seed_ready({"Rain"})
    assert len(added) == len(layered.TYPES) - 2 and "Rain" not in added and "Readings" not in added and layered.get("Kaleidoscope")["shape"] == "any"
    layered.delete("Tunnel")
    assert layered.seed_ready(set()) == [] and "Tunnel" not in layered.names()  # offered once
    path.write_bytes(before) if before else path.unlink()


def test_open_shapes():
    from app import cleanup, device
    path, marker = layered._path(), device.DATA_DIR / "shapes_opened"
    before = path.read_bytes() if path.exists() else None
    marker.unlink(missing_ok=True)
    layered._write([{**layered.default_item("rings", "Closed"), "shape": "wall"}])
    cleanup.open_shapes()
    assert layered.get("Closed")["shape"] == "any" and path.with_name("wizard.json.bak-shapes").exists()
    layered._write([{**layered.default_item("rings", "Closed"), "shape": "tree"}])
    cleanup.open_shapes()  # once: a later choice stays
    assert layered.get("Closed")["shape"] == "tree"
    path.write_bytes(before) if before else path.unlink()


def test_trail_stays():
    for kind in ("kaleidoscope", "mandala", "tunnel"):
        scene = layered.LayeredScene(layered.default_item(kind), LAYOUT, **NO_HA)
        frames = [scene.frame(scene.t0 + k / 12) for k in range(48)]
        assert any(frames[-1]) and frames[-1] != frames[-2], kind
        assert ("prev(" in layered.to_formula(layered.default_item(kind), 0)["code"]) == (kind != "tunnel")


def test_save_makes_and_reuses_channels():
    item = layered.default_item("rings", "One")
    item["bind"] = {"l1.speed": {"sensor": sensor(), "from": 0.2, "to": 9}, "brightness": {"sensor": sensor(), "from": 0.3, "to": 1}}
    before = len(channels.values())
    out = layered.save(item, None, {})["item"]
    cid = out["bind"]["l1.speed"]["channel"]
    assert len(channels.values()) == before + 1 and out["bind"]["brightness"]["channel"] == cid
    assert out["bind"]["l1.speed"]["to"] == 2 and layered.channel_users() == {cid: ["One"]}
    assert "sensor" not in layered.stored()[0]["bind"]["brightness"]

    # own channel: a new scale is written into it
    users = {cid: {"scenes": ["One"]}}
    for b in out["bind"].values():
        b["sensor"]["max"] = 200
    out = layered.save(out, "One", users)["item"]
    assert out["bind"]["brightness"]["channel"] == cid and channels.get(cid)["max"] == 200 and len(channels.values()) == before + 1

    # one of the two sliders changes: it gets its own channel, the other keeps the old settings
    out["bind"]["brightness"]["sensor"]["smooth"] = 15
    out = layered.save(out, "One", users)["item"]
    assert out["bind"]["brightness"]["channel"] != cid and channels.get(cid)["smooth"] == 0

    # shared with a formula: ask first, then "here" or "everywhere"
    users = {cid: {"scenes": ["One", "A formula"]}}
    out["bind"]["l1.speed"]["sensor"]["max"] = 500
    asked = layered.save(out, "One", users)
    assert asked["ask"][0]["used_by"] == ["A formula"] and channels.get(cid)["max"] == 200
    out["bind"]["l1.speed"]["apply"] = "here"
    here = layered.save(out, "One", users)["item"]
    assert here["bind"]["l1.speed"]["channel"] != cid and channels.get(cid)["max"] == 200
    out["bind"]["l1.speed"]["apply"] = "everywhere"
    every = layered.save(out, "One", users)["item"]
    assert every["bind"]["l1.speed"]["channel"] == cid and channels.get(cid)["max"] == 500
    layered.delete("One")
    assert layered.load() == []


def test_formula_of_a_layer():
    item = layered.default_item("rings")
    for kind, t in layered.TYPES.items():
        if t["kind"] != "pattern":
            continue
        out = layered.to_formula(layered.default_item(kind), 0)
        spec = formula.validate_item({"name": "t", "code": out["code"], "params": out["params"]})
        formula.render_spec(LAYOUT, {"duration": 4, "fps": 5}, spec)
    item["bind"] = {"l1.speed": {"sensor": sensor(), "from": 0.2, "to": 0.8}, "l1.width": {"sensor": sensor(), "from": 0.3, "to": 0.9}}
    out = layered.to_formula(item, 0)
    inputs = [{"name": a, "channel": channels.ensure(s)} for a, s in out["inputs"]]
    formula.validate_item({"name": "t", "code": out["code"], "params": out["params"], "inputs": inputs})
    assert "s_speed_phase" in out["code"] and [i["name"] for i in inputs] == ["s_speed", "s_width"]


def test_api_and_play():
    """Save through the API, the effect list of the light and the play path with a fake stream instead of a garland."""
    from app import device, live, main

    item = layered.default_item("spiral", "Wizard spiral")
    item["bind"] = {"l1.twist": {"sensor": sensor(entity="sensor.y"), "from": 0, "to": 2}}
    saved = main.api_wizard_save(main.WizardSave(item=item))["item"]
    cid = saved["bind"]["l1.twist"]["channel"]
    assert main._users()[cid]["scenes"] == ["Wizard spiral"]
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
        out = main.start_random(["Balcony"], None, False)  # no formula is saved here: the pool is the wizard effect
        assert out[0]["live"] == "Wizard spiral" and started[-1].round_theme["palette"]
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
                                                              round_theme={"palette": "fire", "pace": 1.0}, dev={"name": "Balcony"})
        try:
            assert main.api_live_next()[0]["live"] == second and started[-1].name == second
        finally:
            device.live_hosts.pop("test")
            main.devices = real_devices
        main.api_wizard_delete(second)
        clips = main.api_wizard_clips(main.WizardClips(device="Balcony", items=[saved] + layered.variations(saved, 2)))
        assert len(clips["clips"]) == 3 and len(clips["clips"][0]) == 40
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
    assert all(v["layers"][0]["params"]["shift"] == 0.33 for v in layered.variations(item, 3))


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
    saved = layered.save(item, None, {})["item"]["bind"]["jump1"]
    assert (saved["jump"], saved["push"], saved["push_to"]) == ("push", "l1.width", 1) and saved["channel"]
    layered.delete("Pushed")


def test_remove_formulas():
    from app import cleanup, device
    path, marker = formula._path(), device.DATA_DIR / "formulas_removed"
    before = path.read_bytes() if path.exists() else None
    marker.unlink(missing_ok=True)
    names = ["Live tunnel", "Live ribbons", "House live", "Live rings"]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps([{"name": n, "code": "gray(1)"} for n in names]))
    cleanup.remove_formulas()
    assert [i["name"] for i in json.loads(path.read_text())] == ["Live rings"]
    assert len(json.loads(path.with_name("formulas.json.bak-removed").read_text())) == 4
    path.write_text(json.dumps([{"name": "Live ribbons", "code": "gray(1)"}]))
    cleanup.remove_formulas()  # once: one made later stays
    assert json.loads(path.read_text())[0]["name"] == "Live ribbons"
    path.write_bytes(before) if before else path.unlink()
    assert not {e["name"] for e in formula.EXAMPLES} & set(cleanup.REMOVED_FORMULAS)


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
               for v in layered.variations(item, 3) for k in ("strands", "rungs", "glow"))


def test_mandala_inner_flower_and_size():
    base = one("mandala", LAYOUT).frame(1.0)
    for params in ({"core": 0}, {"size": 1.4}):
        assert one("mandala", LAYOUT, **params).frame(1.0) != base, params
    a, b = one("mandala", LAYOUT), one("mandala", LAYOUT, inner=0.5)
    assert run(a)[-1] != run(b)[-1]  # the inner flower has run further
    item = layered.default_item("mandala")
    f = layered.to_formula(item, 0)
    assert "move2 = now * inner" in f["code"]
    formula.compile_formula(f["code"], tuple(p["name"] for p in f["params"]))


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


def test_readings_extras():
    lay = harness.layouts()["wall"]

    def scene(look, level=0.2, **extra):
        item = layered.default_item("readings")
        item["layers"][0]["params"].update(look=look, **extra)
        item["layers"][0]["readings"] = [{"id": "r1", "level": level, "x": 0.5, "y": 0.5}]
        item["bind"] = {"l1.r1": {"sensor": sensor(), "from": 0, "to": 1}}
        value = [100 * level]
        return layered.LayeredScene(item, lay, source=lambda i: (value[0], None), history=lambda i: [], seed=3), value

    for look, key in (("towers", "value_colour"), ("stars", "value_colour"), ("waves", "value_colour"),
                      ("towers", "flicker"), ("bars", "flicker"), ("stars", "flicker"), ("towers", "caps"),
                      ("bars", "caps"), ("towers", "tips"), ("stars", "sharp")):
        assert run(scene(look)[0], 30)[-1] != run(scene(look, **{key: 1})[0], 30)[-1], (look, key)
    # a cap stays where the peak was and comes down to the column
    s, value = scene("towers", 1.0, caps=1)
    run(s, 10)
    value[0] = 0.0
    white = [int((pixels(f).min(axis=1) > 60).sum()) for f in run(s, 100)]
    peak = s.states["l1"][1].peak[0]
    assert white[10] and abs(peak - 0.06) < 0.01, (white[10], peak)


def test_colour_per_arm_and_beat():
    for kind, key in (("spiral", "per_arm"), ("pulse", "beats")):
        a, b = one(kind, LAYOUT), one(kind, LAYOUT, **{key: 1})
        assert run(a, 40)[-1] != run(b, 40)[-1], kind
        item = layered.default_item(kind)
        item["layers"][0]["params"][key] = 1
        f = layered.to_formula(item, 0)
        formula.compile_formula(f["code"], tuple(p["name"] for p in f["params"]))


def test_next_effect():
    scenes = [{"name": n, "code": "gray(1)"} for n in ("A", "B", "C")]
    shapes, running = {"wall": "wall", "tree": "tree"}, {"wall": "A", "tree": "B"}
    for seed in range(10):
        out = rounds.plan(scenes, shapes, running, [], rng=random.Random(seed), skip={"A", "B"})
        assert [g["scene"] for g in out["groups"]] == ["C", "C"]
    out = rounds.plan(scenes[:2], {"wall": "wall"}, {"wall": "A"}, [], skip={"A", "B"})
    assert out["groups"][0]["scene"] == "B"  # everything is shown: still another one than its own


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
