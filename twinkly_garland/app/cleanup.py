"""The one-time upgrade from the stored effects (0.30 and earlier). Every step is safe to repeat.

- the particle effects (particles.json, or the two built-in ones) become wizard effects with a "balls" layer;
- formula effects are gone (0.39.0): formulas.json is moved away and the theme channels leave channels.json;
- instances.json and seeded.json (the library of stored effects) move to DATA_DIR/backup-stored-effects/;
- the movies the old versions wrote into the garlands are erased, once per garland (movie_cleanup.json lists the ones
  still waiting, e.g. because they were offline).
"""
import json
import logging
import os

from . import channels, device, layered, particles

log = logging.getLogger("twinkly.cleanup")

BACKUP_DIR = "backup-stored-effects"


def _pending_path():
    return device.DATA_DIR / "movie_cleanup.json"


def pending() -> list:
    try:
        return json.loads(_pending_path().read_text())["pending"]
    except (OSError, ValueError, KeyError):
        return []


def _set_pending(names: list) -> None:
    device.DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _pending_path().with_name("movie_cleanup.json.tmp")
    tmp.write_text(json.dumps({"pending": names}))
    os.replace(tmp, _pending_path())


def open_shapes() -> None:
    """0.33.0: every saved effect may go to walls and trees. Once (the marker file), so a later restriction stays;
    a changed file is copied to <name>.bak-shapes first."""
    marker = device.DATA_DIR / "shapes_opened"
    if marker.exists():
        return
    path = layered._path()
    if path.exists():
        data = json.loads(path.read_text())
        closed = [i for i in data["items"] if i.get("shape", "any") != "any"]
        if closed:
            bak = path.with_name(path.name + ".bak-shapes")
            if not bak.exists():
                bak.write_bytes(path.read_bytes())
            for item in closed:
                item["shape"] = "any"
            tmp = path.with_name(path.name + ".tmp")
            tmp.write_text(json.dumps(data, indent=1))
            os.replace(tmp, path)
            log.info("%s: %d effects are meant for walls and trees now", path.name, len(closed))
    device.DATA_DIR.mkdir(parents=True, exist_ok=True)
    marker.write_text("")


def _free_backup(path):
    """<name>.bak-formulas, or a numbered one: a backup is never overwritten."""
    bak, n = path.with_name(path.name + ".bak-formulas"), 2
    while bak.exists():
        bak, n = path.with_name(f"{path.name}.bak-formulas-{n}"), n + 1
    return bak


def remove_formula_data() -> None:
    """0.39.0: formula effects and the theme of a round are gone. formulas.json is moved to formulas.json.bak-formulas; the
    theme channels `pace` / `theme` leave channels.json, which is copied first. Safe to repeat."""
    formulas = device.DATA_DIR / "formulas.json"
    if formulas.exists():
        bak = _free_backup(formulas)
        os.replace(formulas, bak)
        log.info("the formula effects were removed; they are kept in %s", bak)
    path = channels._path()
    if path.exists():
        data = json.loads(path.read_text())
        left = [c for c in data["channels"] if c.get("kind", "value") == "value"]
        if len(left) < len(data["channels"]):
            _free_backup(path).write_bytes(path.read_bytes())
            tmp = path.with_name(path.name + ".tmp")
            tmp.write_text(json.dumps({**data, "channels": left}, indent=1))
            os.replace(tmp, path)
            channels.reset_cache()
            log.info("the theme channels were removed")


def upgrade(device_names: list) -> None:
    """The changes of the files in DATA_DIR. Does nothing on a new installation and after the first run."""
    library = device.DATA_DIR / "instances.json"
    balls = device.DATA_DIR / "particles.json"
    if balls.exists() or library.exists():  # before the library moves: its presence says "an upgrade", not a new install
        items = [particles.validate_item(i) for i in json.loads(balls.read_text())] if balls.exists() else particles.defaults()
        added = layered.adopt_particles(items)
        if added:
            log.info("particle effects moved to the wizard: %s", ", ".join(added))
        if balls.exists():
            os.replace(balls, balls.with_name("particles.json.bak"))
    if not library.exists():
        return
    _set_pending(device_names)  # first: an interrupted run must not forget the movies
    dst = device.DATA_DIR / BACKUP_DIR
    dst.mkdir(exist_ok=True)
    for name in ("seeded.json", "instances.json"):  # instances.json last: it marks an unfinished upgrade
        src = device.DATA_DIR / name
        if src.exists():
            os.replace(src, dst / name)
    log.info("the library of stored effects was moved to %s", dst)


def wipe(dev: dict) -> bool:
    """Erase the movies of one pending garland. True = it was showing a movie or a stream and is dark now, so the caller
    should start a live scene. A garland that was off stays off. Raises when the garland cannot be reached."""
    host = dev["host"]
    with device.control_lock(host), device.lock_for(host):
        if host in device.scanning_hosts or host in device.live_hosts:
            return False  # later
        ci = device.connect(host)
        dark = False
        if device.retry(ci.get_movies)["movies"]:
            mode = device.retry(ci.get_mode).get("mode")
            device.retry(ci.set_mode, "off")  # the firmware wipes only while the LEDs are off
            device.retry(ci.delete_movies)
            if device.retry(ci.get_movies)["movies"]:
                raise RuntimeError("the device did not delete its movies")
            if mode in ("movie", "rt"):
                dark = True
            elif mode and mode != "off":
                device.retry(ci.set_mode, mode)
            log.info("%s: the stored movies were erased", dev["name"])
    _set_pending([n for n in pending() if n != dev["name"]])
    return dark
