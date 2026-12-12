"""Checks of the particle prototype: physics and the frame. Run: python tests/test_particles.py"""
import numpy as np

import harness  # noqa: F401  (test data directory and import path)
from app import particles

LAYOUT = harness.layouts()["wall"]
NO_HA = {"source": lambda inp: (None, None), "history": lambda inp: [], "seed": 3}


def scene(params=None, **spec):
    return particles.ParticleScene({"params": params or {}, **spec}, LAYOUT, **NO_HA)


def test_frame_size_and_light():
    out = scene().frame(100.0)
    assert len(out) == 3 * len(LAYOUT) and max(out) > 100


def test_balls_stay_inside():
    for name, preset in particles.PRESETS.items():
        s = scene(preset)
        for k in range(600):
            s.step(0.05)
            assert np.all(s.pos >= s.rad[:, None] - 1e-6), name
            assert np.all(s.pos[:, 0] <= s.width - s.rad + 1e-6) and np.all(s.pos[:, 1] <= 1 - s.rad + 1e-6), name


def test_elastic_hit_keeps_momentum_and_energy():
    s = scene({"count": 2, "keep_speed": 0.0, "on_hit": "none"})
    s.rad[:] = 0.1
    s.pos = np.array([[0.30, 0.5], [0.52, 0.5]])
    s.vel = np.array([[0.5, 0.0], [-0.2, 0.0]])
    s.step(0.05)
    assert np.allclose(s.vel, [[-0.2, 0.0], [0.5, 0.0]])  # equal masses exchange their speeds


def test_bound_input_changes_speed():
    s = scene(inputs=[{"name": "p", "entity": "sensor.x", "min": 0, "max": 1, "smooth": 0, "default": 1.0}], bind={"speed": ("p", 0.1, 0.9)})
    assert abs(s.param("speed") - 0.9) < 1e-9


def test_jump_throws_the_balls_up():
    value = [0.0]
    s = particles.ParticleScene({"inputs": [{"name": "p", "entity": "sensor.x", "min": 0, "max": 1, "smooth": 0, "default": 0.0}], "kick": "p"},
                                LAYOUT, source=lambda inp: (value[0], value[0]), history=lambda inp: [], seed=3)
    for k in range(100):
        s.frame(s.t0 + k * 0.1)
    value[0] = 1.0
    s.frame(s.t0 + 10.1)
    assert s.kicks_seen == 1, s.kicks_seen
    s.throw()  # checked directly: within a frame a thrown ball may already hit the top or another ball
    assert np.all(s.vel[:, 1] > 0.5)


def test_resting_balls_jump_again():
    s = scene({**particles.PRESETS["drop"], "count": 2})
    s.pos = np.array([[0.2, s.rad[0]], [0.8, s.rad[1]]])
    s.vel[:] = [[0.3, 0.0], [0.0, 0.0]]  # a rolling ball counts as resting too
    s.step(0.01)
    assert np.all(s.vel[:, 1] > 0.5)


def test_saved_effects_and_play():
    """Save and load, the effect list of the light, and the play path with a fake stream instead of a garland."""
    from app import channels, device, live, main

    cid = channels.create({"name": "power", "entity": "sensor.x", "min": 0, "max": 100})["id"]
    items = particles.load()
    assert [i["name"] for i in items] == ["Billiard balls", "Falling balls"]
    items[1].update(kick=cid, bind={"speed": {"channel": cid, "from": 0.2, "to": 9.0}, "radius": {"channel": cid}})
    saved = particles.save(items)[1]
    assert saved["bind"] == {"speed": {"channel": cid, "from": 0.2, "to": 1.5}}  # clamped; the size cannot follow a sensor
    assert main._users()[cid]["scenes"] == ["Falling balls"]

    started = []

    class Stream:
        def __init__(self, dev, scene, name, fps, in_round=False):
            self.scene, self.name, self.fps = scene, name, fps
            started.append(self)

        def start(self, inherit=None):
            assert len(self.scene.frame()) == 3 * len(LAYOUT)

    real = live.LiveStream, device.render_layout, main.find_device
    live.LiveStream, device.render_layout = Stream, lambda dev, mapping="plane": LAYOUT
    main.find_device = lambda n: {"name": n, "host": "test"}
    try:
        assert "live:Falling balls" in main._BridgeGlue().effect_names({"name": "Balcony"})
        out = main.start_live("Falling balls", ["Balcony"])
        assert out[0]["live"] == "Falling balls" and started[0].scene.kick_input == cid, out
    finally:
        live.LiveStream, device.render_layout, main.find_device = real


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
