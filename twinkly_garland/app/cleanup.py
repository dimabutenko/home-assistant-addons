"""Changes of the files in DATA_DIR at start-up. Every step is safe to repeat.

0.40.0: channels are gone, every binding of a saved effect carries its own sensor settings. wizard.json and channels.json
are kept as *.bak-channels. Files of formula effects and backups of older upgrades are deleted.
"""
import json
import logging
import os
import shutil

from . import device, layered, sensors

log = logging.getLogger("twinkly.cleanup")

# exact names: the *.bak-channels backups of this upgrade are not among them
OLD_FILES = ("formulas.json", "formulas.json.bak-removed", "formulas.json.bak-shapes", "formulas.json.bak-0.20",
             "wizard.json.bak", "wizard.json.bak-particles", "wizard.json.bak-shapes", "particles.json.bak",
             "movie_cleanup.json", "shapes_opened")
OLD_PATTERNS = ("formulas.json.bak-formulas*", "channels.json.bak-formulas*")  # numbered copies too
OLD_FOLDERS = ("backup-stored-effects",)


def inline_channels() -> None:
    """Moves the settings of every channel into the bindings that read it. A binding whose channel is missing or has no
    entity is dropped. channels.json is moved away last: its presence marks an unfinished upgrade."""
    path = device.DATA_DIR / "channels.json"
    if not path.exists():
        return
    by_id = {c["id"]: c for c in json.loads(path.read_text())["channels"] if c.get("kind", "value") == "value"}
    items = layered.stored()
    changed = False
    for item in items:
        bind = {}
        for slot, b in item.get("bind", {}).items():
            if "channel" not in b:
                bind[slot] = b
                continue
            changed = True
            c = by_id.get(b["channel"])
            if c is None or not c.get("entity"):
                log.warning("effect %s: %s had no sensor and is not bound any more", item.get("name"), slot)
                continue
            rest = {k: v for k, v in b.items() if k != "channel"}
            bind[slot] = {"sensor": sensors.clean(c), **rest}
        item["bind"] = bind
    if changed:
        bak = layered._path().with_name("wizard.json.bak-channels")
        if not bak.exists():
            bak.write_bytes(layered._path().read_bytes())
        layered._write(items)
    bak = path.with_name("channels.json.bak-channels")
    if bak.exists():
        path.unlink()
    else:
        os.replace(path, bak)
    log.info("the channels moved into the effects")


def remove_old_files() -> None:
    found = [device.DATA_DIR / n for n in OLD_FILES]
    for pattern in OLD_PATTERNS:
        found += sorted(device.DATA_DIR.glob(pattern))
    for path in found:
        if path.is_file():
            path.unlink()
            log.info("deleted the old file %s", path.name)
    for name in OLD_FOLDERS:
        path = device.DATA_DIR / name
        if path.is_dir():
            shutil.rmtree(path)
            log.info("deleted the old folder %s", name)
