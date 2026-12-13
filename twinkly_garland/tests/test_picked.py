"""The picked sensors (app/picked.py): made once from the saved effects, then changed only by the user."""
import json

import harness  # noqa: F401  (a temporary DATA_DIR)
from app import device, hadata, layered, picked


def effect(name: str, *entities: str) -> dict:
    return {"name": name, "bind": {f"s{i}": {"sensor": {"entity": e}} for i, e in enumerate(entities)}}


def main() -> None:
    path = device.DATA_DIR / "picked.json"
    layered._write([effect("a", "sensor.power", "sun.sun"), effect("b", "sensor.power")])

    assert picked.load() == ["sensor.power", "sun.sun"]  # made from the effects
    assert picked.change(["sensor.cpu", "sensor.power"], ["sun.sun"]) == ["sensor.cpu", "sensor.power"]
    assert json.loads(path.read_text()) == {"entities": ["sensor.cpu", "sensor.power"]}

    assert picked.change([], ["sensor.cpu", "sensor.power"]) == []
    assert picked.load() == []  # an emptied list is not filled again

    try:
        picked.change(["Not an entity"], [])
        raise AssertionError("a bad id was accepted")
    except ValueError:
        pass
    assert picked.load() == []

    path.write_text("{")  # a broken file gives an empty list and is left as it is
    assert picked.load() == [] and path.read_text() == "{"

    day = [{"state": v} for v in ("2", "unavailable", "2", "7.5", "nan", "-1", "-1")]
    got = hadata.summary(day)
    assert (got["changes"], got["values"], got["lo"], got["hi"]) == (3, 4, -1.0, 7.5)
    assert hadata.summary([{"state": "on"}, {"state": "off"}]) == {"changes": 1, "values": 2, "lo": None, "hi": None,
                                                                  "peaks": 0, "chart": []}

    def at(hour: float, value: float) -> dict:
        return {"state": str(value), "last_changed": f"1970-01-01T{int(hour):02d}:{int(hour % 1 * 60):02d}:00+00:00"}

    # one short peak up and back: two jumps, and the chart keeps its height
    got = hadata.summary([at(0, 10), at(3, 90), at(3.02, 10), at(9, 12)])
    assert got["peaks"] == 2 and len(got["chart"]) == hadata.CHART_POINTS
    assert max(h for _, h in got["chart"]) == 90 and got["chart"][-1] == [12, 12]
    # a slow climb over the same range is no peak
    assert hadata.summary([{"state": str(v), "last_changed": f"1970-01-01T00:00:{v:02d}+00:00"} for v in range(60)])["peaks"] == 0

    # no Home Assistant: no areas, and no error
    hadata._areas.update(t=0.0)
    hadata._http.post = lambda *a, **k: (_ for _ in ()).throw(hadata.requests.ConnectionError())
    assert hadata.areas() == {}
    print("picked ok")


if __name__ == "__main__":
    main()
