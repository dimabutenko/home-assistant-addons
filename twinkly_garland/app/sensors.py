"""The settings of one sensor that an effect reads: an entity (and optionally an attribute) with the range that becomes
0..1, the smoothing, the jump threshold, the auto range and a default value. Every binding of a saved effect carries its
own copy (app/layered.py)."""
import re

ENTITY_RE = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")
DEFAULT_ON_STATES = ["on", "home", "playing", "cleaning", "heat", "heating", "open", "detected"]
FIELDS = ("entity", "attribute", "min", "max", "smooth", "default", "auto", "span", "kick", "on_states")


class SensorError(ValueError):
    pass


def _num(d: dict, key: str, default: float) -> float:
    v = d.get(key)
    try:
        return float(default if v is None or v == "" else v)
    except (TypeError, ValueError):
        raise SensorError(f"{key} must be a number") from None


def _entity(d: dict) -> str:
    entity = str(d.get("entity") or "").strip()
    if entity and not ENTITY_RE.match(entity):
        raise SensorError("entity must look like sensor.power_total")
    return entity


def _on_states(d: dict) -> list:
    on = d.get("on_states") or DEFAULT_ON_STATES
    if isinstance(on, str):
        on = [x.strip().lower() for x in on.split(",") if x.strip()]
    return [str(x).lower() for x in on]


def clean(d: dict) -> dict:
    """The fields of a sensor (FIELDS), validated."""
    lo, hi = _num(d, "min", 0), _num(d, "max", 1)
    if lo == hi:
        raise SensorError("min and max must differ")
    return {"entity": _entity(d), "attribute": str(d.get("attribute") or "").strip(), "min": lo, "max": hi,
            "smooth": min(120.0, max(0.0, _num(d, "smooth", 2))), "default": min(1.0, max(0.0, _num(d, "default", 0.5))),
            "auto": bool(d.get("auto", False)), "span": max(0.0, _num(d, "span", 0.0)),
            "kick": min(0.5, max(0.02, _num(d, "kick", 0.12))), "on_states": _on_states(d)}
