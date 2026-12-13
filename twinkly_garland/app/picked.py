"""The entities picked on the page "Sensors": the only ones the editor offers. Kept in DATA_DIR/picked.json.

Without the file (an install or an upgrade to 1.1) the list starts with the entities the saved effects already use; after
that only the user changes it, an emptied list stays empty. An effect keeps its sensor when the sensor is not picked.
"""
import json
import logging
import os
import threading

from . import device, layered
from .hadata import ENTITY_RE

log = logging.getLogger("twinkly.picked")
_lock = threading.RLock()


def _path():
    return device.DATA_DIR / "picked.json"


def _write(entities: list) -> None:
    device.DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = _path().with_name("picked.json.tmp")
    tmp.write_text(json.dumps({"entities": entities}, indent=1))
    os.replace(tmp, _path())


def _used() -> list:
    """The entities bound in the saved effects."""
    found = {str((b.get("sensor") or {}).get("entity") or "") for it in layered.stored() for b in (it.get("bind") or {}).values()}
    return sorted(e for e in found if ENTITY_RE.match(e))


def load() -> list:
    with _lock:
        try:
            return list(json.loads(_path().read_text())["entities"])
        except FileNotFoundError:
            entities = _used()
            _write(entities)
            return entities
        except (ValueError, KeyError, TypeError):
            log.exception("picked.json cannot be read")
            return []


def change(add: list, remove: list) -> list:
    """Adds and removes entities; returns the list as saved."""
    bad = [e for e in add if not ENTITY_RE.match(e)]
    if bad:
        raise ValueError("entity must look like sensor.power_total")
    with _lock:
        entities = sorted((set(load()) | set(add)) - set(remove))
        _write(entities)
        return entities
