"""The upgrade of the stored data (0.40.0: channels into the effects, old files deleted) and what `effect` accepts.
Run: python tests/test_upgrade.py"""
import json

from fastapi import HTTPException

import harness  # noqa: F401  (test data directory and import path)
from app import cleanup, device, layered, main

LAYOUT = harness.layouts()["wall"]
DEV = {"name": "Wall", "host": "test"}


def clear():
    for p in device.DATA_DIR.glob("*.json*"):
        p.unlink()


def stored_effect(name: str, bind: dict) -> dict:
    return {**layered.default_item("rings", name), "bind": bind}


def test_channels_move_into_the_effects_once():
    clear()
    value = {"id": "c1", "name": "power", "kind": "value", "entity": "sensor.x", "min": 5, "max": 100, "smooth": 3,
             "default": 0.3, "auto": True, "kick": 0.2}
    channels = [{"id": "pace", "name": "Pace", "kind": "pace"}, value, {**value, "id": "c2", "name": "unbound", "entity": ""}]
    (device.DATA_DIR / "channels.json").write_text(json.dumps({"schema": 1, "channels": channels}))
    bind = {"l1.speed": {"channel": "c1", "from": 0.2, "to": 1.5, "jump": "flash"}, "brightness": {"channel": "c2", "from": 0.3, "to": 1},
            "l1.opacity": {"channel": "gone", "from": 0, "to": 1}}
    layered._write([stored_effect("One", bind)])
    cleanup.inline_channels()
    after = (device.DATA_DIR / "wizard.json").read_bytes()
    cleanup.inline_channels()  # safe to repeat
    assert (device.DATA_DIR / "wizard.json").read_bytes() == after
    got = layered.stored()[0]["bind"]
    assert list(got) == ["l1.speed"] and "channel" not in got["l1.speed"] and got["l1.speed"]["jump"] == "flash"
    s = got["l1.speed"]["sensor"]
    assert (s["entity"], s["min"], s["max"], s["smooth"], s["default"], s["auto"], s["kick"]) == ("sensor.x", 5, 100, 3, 0.3, True, 0.2)
    assert layered.get("One")["bind"]["l1.speed"]["to"] == 1.5
    assert not (device.DATA_DIR / "channels.json").exists() and (device.DATA_DIR / "channels.json.bak-channels").exists()
    old = json.loads((device.DATA_DIR / "wizard.json.bak-channels").read_text())
    assert old["items"][0]["bind"]["brightness"]["channel"] == "c2"


def test_old_files_are_deleted():
    clear()
    gone = ["formulas.json", "formulas.json.bak-formulas", "formulas.json.bak-formulas-2", "formulas.json.bak-removed",
            "channels.json.bak-formulas", "wizard.json.bak", "wizard.json.bak-particles", "particles.json.bak", "movie_cleanup.json"]
    kept = ["wizard.json", "settings.json", "palettes.json", "wizard.json.bak-channels", "channels.json.bak-channels"]
    for name in gone + kept:
        (device.DATA_DIR / name).write_text("{}")
    folder = device.DATA_DIR / "backup-stored-effects"
    folder.mkdir(exist_ok=True)
    (folder / "instances.json").write_text("[]")
    cleanup.remove_old_files()
    cleanup.remove_old_files()
    assert not any((device.DATA_DIR / n).exists() for n in gone) and not folder.exists()
    assert all((device.DATA_DIR / n).exists() for n in kept)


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


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
