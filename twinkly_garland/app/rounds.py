"""The choice of a `random` round: which effect each garland gets.
Pure logic (no Home Assistant, no devices), so it can be checked on stubs."""
import random


def plan(scenes: list, shapes: dict, running: dict, recent: list, rng=random, skip: set = frozenset()) -> dict:
    """scenes: the saved effects; shapes: {device: "wall" | "tree"}; running: {device: name of its live effect or None};
    recent: names of the effects of the round that another garland (not in this call) started a moment ago, newest first;
    skip: effects not to pick while there is another one ("next effect": what any garland shows now).
    A garland takes an effect meant for its shape or for any; garlands share an effect where the pools allow it.
    Returns {"groups": [{"devices": [...], "scene": name | None, "kept": bool, "error": str | None}]}."""
    by_shape: dict = {}
    for n, shp in shapes.items():
        by_shape.setdefault(shp, []).append(n)
    chosen = recent[:1]  # effects of this round so far: the next kind of garland joins one if it may
    out = []
    for shp, group in by_shape.items():
        pool = sorted(f["name"] for f in scenes if f.get("shape", "any") in ("any", shp))
        if not pool:
            out.append({"devices": group, "scene": None, "kept": False, "error": f"no live effect is meant for a {shp}"})
            continue
        joined = next((s for s in chosen if s in pool), None)
        if joined is None:
            current = {running[n] for n in group if running.get(n)}
            fresh = [p for p in pool if p not in current | skip] or [p for p in pool if p not in current]
            if not fresh:  # nothing else to switch to: what runs keeps running (and nothing running: the first of the pool)
                out.append({"devices": group, "scene": None if current else pool[0], "kept": bool(current), "error": None})
                continue
            joined = rng.choice(fresh)
        chosen.append(joined)
        out.append({"devices": group, "scene": joined, "kept": False, "error": None})
    return {"groups": out}
