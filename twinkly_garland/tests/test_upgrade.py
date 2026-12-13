"""The one-time upgrade from the stored effects, what `effect` accepts, and the removal of the formula effects (0.39.0). Fake garlands, no device. Run: python tests/test_upgrade.py"""
import json

from fastapi import HTTPException

import harness  # noqa: F401  (test data directory and import path)
from app import channels, cleanup, device, layered, main, particles

LAYOUT = harness.layouts()["wall"]
DEV = {"name": "Wall", "host": "test"}


def clear():
    for p in device.DATA_DIR.glob("*.json*"):
        p.unlink()
    channels.reset_cache()


class Garland:
    def __init__(self, mode: str, movies: int):
        self.mode, self.movies, self.calls = mode, movies, []

    def get_movies(self):
        return {"movies": [{"id": i} for i in range(self.movies)]}

    def get_mode(self):
        return {"mode": self.mode}

    def set_mode(self, mode):
        self.calls.append(mode)
        self.mode = mode

    def delete_movies(self):
        assert self.mode == "off"
        self.movies = 0


def test_new_installation_is_left_alone():
    clear()
    cleanup.upgrade(["Wall"])
    assert cleanup.pending() == [] and layered.names() == []


def test_library_and_particles_move_once():
    clear()
    cid = channels.create({"name": "power", "entity": "sensor.x", "min": 0, "max": 100})["id"]
    items = particles.defaults()
    items[1].update(kick=cid, bind={"speed": {"channel": cid, "from": 0.2, "to": 1.0}})
    (device.DATA_DIR / "particles.json").write_text(json.dumps(items))
    (device.DATA_DIR / "instances.json").write_text("[]")
    (device.DATA_DIR / "seeded.json").write_text("[]")
    cleanup.upgrade(["Wall", "Tree"])
    cleanup.upgrade(["Wall", "Tree"])  # safe to repeat
    assert layered.names() == ["Billiard balls", "Falling balls"]
    ball = layered.get("Falling balls")
    assert ball["event"] == "throw" and ball["bind"]["event"]["channel"] == cid and ball["bind"]["l1.speed"]["to"] == 1.0
    assert ball["layers"][0]["params"]["gravity"] == 1.6 and ball["layers"][0]["params"]["on_hit"] == "swap"
    layered.LayeredScene(ball, LAYOUT, source=lambda i: (None, None), history=lambda i: []).frame()
    backup = device.DATA_DIR / cleanup.BACKUP_DIR
    assert (backup / "instances.json").exists() and (backup / "seeded.json").exists()
    assert not (device.DATA_DIR / "instances.json").exists() and (device.DATA_DIR / "particles.json.bak").exists()
    assert cleanup.pending() == ["Wall", "Tree"]


def test_wipe():
    real = device.connect, device.retry
    try:
        for mode, movies, dark, after in (("movie", 3, True, "off"), ("off", 3, False, "off"), ("color", 2, False, "color"), ("movie", 0, False, "movie")):
            clear()
            cleanup._set_pending(["Wall", "Tree"])
            g = Garland(mode, movies)
            device.connect, device.retry = lambda host: g, lambda fn, *a: fn(*a)
            assert cleanup.wipe(DEV) is dark and g.movies == 0 and g.mode == after, (mode, movies, g.mode)
            assert cleanup.pending() == ["Tree"]

        def offline(host):
            raise OSError("offline")
        clear()
        cleanup._set_pending(["Wall"])
        device.connect = offline
        try:
            cleanup.wipe(DEV)
        except OSError:
            pass
        assert cleanup.pending() == ["Wall"]  # tried again later
    finally:
        device.connect, device.retry = real


def test_effect_names_of_play():
    real = main.start_live, main.find_device
    main.find_device = lambda n: DEV
    main.start_live = lambda scene, names, *a, **k: [{"device": n, "live": scene} for n in names]
    try:
        assert main.api_play(main.PlayReq(effect="random", devices=["Wall"]))[0]["live"] == "random"
        assert main.api_play(main.PlayReq(effect="live:Flame", devices=["Wall"]))[0]["live"] == "Flame"
        for bad in ("live:random", "flame"):
            try:
                main.api_play(main.PlayReq(effect=bad, devices=["Wall"]))
                raise AssertionError(bad)
            except HTTPException as exc:
                assert exc.status_code == 404
    finally:
        main.start_live, main.find_device = real


def test_formula_data_is_removed_once():
    clear()
    path, chans = device.DATA_DIR / "formulas.json", device.DATA_DIR / "channels.json"
    value = {"id": "c1", "name": "power", "kind": "value", "entity": "sensor.x"}
    theme = [{"id": "pace", "name": "Pace", "kind": "pace"}, {"id": "theme", "name": "Theme palette", "kind": "palette"}]
    path.write_text('[{"name": "Live rings"}]')
    chans.write_text(json.dumps({"schema": 1, "channels": theme + [value]}))
    cleanup.remove_formula_data()
    cleanup.remove_formula_data()  # safe to repeat
    assert not path.exists() and (device.DATA_DIR / "formulas.json.bak-formulas").read_text() == '[{"name": "Live rings"}]'
    assert [c["id"] for c in json.loads(chans.read_text())["channels"]] == ["c1"] == [c["id"] for c in channels.all_channels()]
    assert len(json.loads((device.DATA_DIR / "channels.json.bak-formulas").read_text())["channels"]) == 3
    path.write_text("[1]")  # an older version ran again: the first backup stays
    cleanup.remove_formula_data()
    assert (device.DATA_DIR / "formulas.json.bak-formulas").read_text() == '[{"name": "Live rings"}]'
    assert (device.DATA_DIR / "formulas.json.bak-formulas-2").read_text() == "[1]"


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
