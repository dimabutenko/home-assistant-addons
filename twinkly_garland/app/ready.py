"""The ready two-layer effects of the Library: a calm base that lights every LED and a bright top, each driven by a sensor.

Plain data: layered.seed_ready() completes every record with layered.clean() and adds it once (a deleted effect does not
come back). The entities are those of the home the add-on was made for; where one is missing, the effect plays with the
middle of its range.
"""
from . import nature, sparks, swarm

BASE_LEVEL = 0.3    # of the bases, brightness as the eye sees it
CALM_LEVEL = 0.24   # of the bases under the scenes of sparks

# entities
POWER = "sensor.main_energy_sensor_power"
OUT_TEMP = "sensor.outside_temperature_temperature"
OUT_HUMIDITY = "sensor.outside_temperature_humidity"
ROOM_TEMP = "sensor.living_room_temperature_temperature"
WIFI_DOWN = "sensor.keenetic_titan_wifistation_internal_downlink_speed"
WIFI_CLIENTS = "sensor.keenetic_titan_clients_wifi"
VPN_DOWN = "sensor.vpn_hutor_download_speed"
CPU = "sensor.system_monitor_processor_use"
BOILER = "sensor.tenko_power"
WATER = "sensor.water_purifier_water_consumption"
WEATHER = "weather.forecast_home"
SUN = "sun.sun"


def _layer(kind: str, lid: str, palette: list | None = None, blend: str = "normal", base: float = 0.0, **params) -> dict:
    return {"id": lid, "type": kind, "blend": blend, "base": base, "palette": palette, "params": params}


def _wave(colours: list, angle: float = 0.25, scale: float = 0.7, speed: float = 0.08, base: float = BASE_LEVEL) -> tuple:
    return colours, _layer("wave", "l1", base=base, angle=angle, scale=scale, speed=speed)


def _sparks(colours: list, **params) -> dict:
    return _layer("sparks", "l2", palette=colours, blend="over", **params)


def _range(entity: str, lo: float, hi: float, start: float, end: float, attribute: str = "", smooth: float = 10) -> dict:
    """A slider goes from `start` to `end` while the sensor goes from `lo` to `hi`."""
    return {"sensor": {"entity": entity, "attribute": attribute, "min": lo, "max": hi, "smooth": smooth}, "from": start, "to": end}


def _auto(entity: str, span: float, start: float, end: float, smooth: float = 10) -> dict:
    """The same with the range of the last half hour, at least `span` wide."""
    return {"sensor": {"entity": entity, "min": 0, "max": span, "span": span, "auto": True, "smooth": smooth}, "from": start, "to": end}


def _jump(entity: str, span: float) -> dict:
    """The event sensor: only its jumps count."""
    return {"sensor": {"entity": entity, "min": 0, "max": span, "span": span, "auto": True, "smooth": 0}}


def _effect(key: str, name: str, base: tuple, top: dict, bind: dict, event: str = "none", colors: dict | None = None) -> dict:
    colours, bottom = base
    return {"key": key, "item": {"name": name, "brightness": 0.9, "event": event, "bind": bind, "layers": [bottom, *(top if isinstance(top, list) else [top])],
                                 "colors": colors or {"mode": "fixed", "palettes": [colours]}}}


# ---- two layers ---------------------------------------------------------------------------------------------

def _two_layers() -> list:
    return [
        _effect("neon-snow", "Neon snow", _wave(["#8000ff", "#2040ff", "#00a0a0"]),
                _sparks(["#ff00c8", "#ff00c8", "#ffffff", "#00e5ff"], rhythm=sparks.SETS, rate=7, density=0.14),
                {"l2.density": _range(OUT_TEMP, -15, 10, 0.25, 0.06)}),
        _effect("embers", "Glowing embers", _wave(["#ff0800", "#ff3000", "#801000"], scale=1.0, speed=0.35),
                _sparks(["#ffb000", "#ffb000", "#ffd050", "#ffffa0"], rise=0.05, fall=0.4, density=0.1),
                {"l2.density": _auto(POWER, 500, 0.04, 0.3)}),
        _effect("golden", "Golden ratio", _wave(["#ff2a50", "#ff5a10"], speed=0.1),
                _sparks(["#fff0c8", "#fff0c8"], rhythm=sparks.GOLDEN_CLOCKS, rate=1.6, length=0.25, density=0.1),
                {"l2.density": _range(SUN, -6, 20, 0.25, 0.06, attribute="elevation")}),
        _effect("interference", "Interference",
                (["#0030ff", "#00a0ff", "#00ffc0"],
                 _layer("ripple", "l1", base=BASE_LEVEL, sources=2, rings=3, speed=0.5, cx=0.2, cy=0.25)),
                _sparks(["#ffffff", "#ffffff", "#ffe000"], rhythm=sparks.SETS, rate=9, density=0.12, follow=1),
                {"l1.speed": _auto(WIFI_DOWN, 20, 0.15, 0.9)}),
        _effect("fireflies", "Fireflies in step", _wave(["#00a040", "#008070", "#204090"], speed=0.07),
                _sparks(["#c0ff00", "#c0ff00", "#ffe000"], rhythm=sparks.SYNC_CLOCKS, rate=1.1, length=0.25, cycle=10,
                        density=0.12),
                {"l2.rate": _range(ROOM_TEMP, 18, 27, 0.5, 2.0)}),
        _effect("rgb-dice", "RGB dice", _wave(["#4050c0", "#a060b0", "#30a0a0"]),
                _sparks(["#ff0000", "#ff0000", "#ffff00", "#00ff00", "#0040ff", "#ff00ff"], rhythm=sparks.SETS, rate=6,
                        density=0.22),
                {"l2.rate": _auto(CPU, 30, 3, 10)}),
        _effect("pendulums", "Pendulums", _wave(["#ff0060", "#ff9000", "#00d0ff", "#6030ff", "#ff0060"]),
                _sparks(["#ffffff", "#ffffff", "#ffd0f0", "#d0f0ff"], rhythm=sparks.RANDOM_CLOCKS, climb=1, rate=0.8,
                        length=0.25, density=0.25),
                {"l2.rate": _range(WEATHER, 0, 30, 0.4, 1.8, attribute="wind_speed")}),
        _effect("northern-lights", "Northern lights",
                (None, _layer("aurora", "l1", base=BASE_LEVEL)),
                _sparks(["#d0fff0", "#d0fff0", "#ff80e0"], rhythm=sparks.SETS, rate=10, density=0.1, follow=1),
                {"colors": {"sensor": {"entity": OUT_TEMP, "min": -15, "max": 25, "smooth": 30}}},
                colors={"mode": "blend", "palettes": [["#00c0d0", "#2060ff", "#7020ff"], ["#00ff70", "#a0e040", "#ff20a0"]]}),
        _effect("galaxy", "Galaxy",
                (["#4000ff", "#a000ff", "#ff3080"],
                 _layer("spiral", "l1", base=BASE_LEVEL, arms=3, width=1, per_arm=1, speed=0.3)),
                _sparks(["#80e0ff", "#80e0ff", "#ffffff", "#ffd080"], rhythm=sparks.RANDOM_CLOCKS, rate=2.2, length=0.3,
                        density=0.12, follow=1),
                {"l1.speed": _auto(VPN_DOWN, 10, 0.08, 0.8)}),
        _effect("chaos", "Chaos", _wave(["#0040c0", "#00b090", "#6030a0"]),
                _sparks(["#f0f000", "#f0f000", "#ff4000", "#ff0080"], rhythm=sparks.SETS, rate=6, strength="spread",
                        density=0.18),
                {"l2.rate": _range(OUT_HUMIDITY, 40, 100, 2, 10)}),
        _effect("salute", "Salute", _wave(["#1030a0", "#401890", "#005070"], speed=0.06),
                _layer("fireworks", "l2", palette=["#ff2020", "#ffb000", "#30ff60", "#20e0ff", "#e040ff"], blend="over"),
                {"l2.rate": _auto(POWER, 500, 0.2, 1.5), "event": _jump(POWER, 500)}, event="throw"),
        _effect("candy-frost", "Candy frost",
                (["#ff0018", "#c0d0ff"], _layer("candy", "l1", base=BASE_LEVEL, count=6, angle=0.125, speed=0.1)),
                _sparks(["#ffffff", "#ffffff"], rhythm=sparks.RANDOM_CLOCKS, rate=1.5, length=0.25, density=0.09),
                {"l2.density": _range(OUT_HUMIDITY, 40, 100, 0.04, 0.2)}),
    ]


# ---- sparks over calm bases ---------------------------------------------------------------------------------

_CALM = (("#102080", "#006070", "#401870"), ("#300860", "#701050", "#102070"), ("#003830", "#104090", "#003050"),
         ("#401050", "#802030", "#201860"), ("#004050", "#205030", "#102060"), ("#201070", "#005080", "#500850"),
         ("#501820", "#302060", "#104050"), ("#083858", "#381868", "#083830"), ("#282870", "#582048", "#084848"),
         ("#102850", "#503010", "#301048"), ("#003050", "#284018", "#381050"))

_WARM = ["#ffd060", "#ffd060", "#fff4e0"]
_LIGHT = ["#80d0ff", "#80d0ff", "#ffffff", "#ffc060"]


def _scenes() -> list:
    scenes = [
        ("flocks", "Flocks of light",
         _sparks(_WARM, born="in flocks", rise=0.3, fall=0.8, density=0.2),
         {"l2.density": _range(WIFI_CLIENTS, 5, 25, 0.08, 0.35)}),
        ("bell", "Travelling bell",
         _sparks(_LIGHT, born="round a moving height", rhythm=sparks.SETS, rate=8, density=0.2),
         {"l2.drift": _range(ROOM_TEMP, 18, 27, 0.2, 1.2)}),
        ("runners", "Runners",
         _sparks(_WARM, order=swarm.RUNNERS, points=14),
         {"l2.speed": _auto(WIFI_DOWN, 20, 0.15, 0.8)}),
        ("keep-apart", "Keep apart",
         _sparks(_LIGHT, order=swarm.APART, points=14),
         {"l2.points": _range(WIFI_CLIENTS, 5, 25, 6, 30)}),
        ("chain", "Chain reaction",
         _sparks(_WARM, order=swarm.CHAIN),
         {"l2.starts": _auto(POWER, 500, 0.2, 2.5), "event": _jump(POWER, 500)}),
        ("dusk", "Stars at dusk",
         _sparks(["#9ac0ff", "#9ac0ff", "#ffffff", "#fff0c0", "#ffb070"], order="stars at dusk", density=0.25, cycle=45),
         {"l2.density": _range(WEATHER, 0, 100, 0.35, 0.05, attribute="cloud_coverage", smooth=30)}),
        ("drizzle", "Drizzle",
         _sparks(["#73d9ff", "#73d9ff", "#c0f0ff"], order="rain drops", rise=0.12, fall=0.9),
         {"l2.density": _range(OUT_HUMIDITY, 40, 100, 0.04, 0.3)}),
        ("wind", "Wind in leaves",
         _sparks(["#40ff60", "#40ff60", "#c0ff30", "#ffd020"], order=nature.WIND),
         {"l2.gusts": _range(WEATHER, 0, 30, 0.15, 1.2, attribute="wind_speed")}),
        ("coals", "Coals in the wind",
         _sparks(["#801000", "#ff3000", "#ff9000", "#ffe080"], order=nature.COALS),
         {"l2.breaths": _range(BOILER, 0, 9, 0.8, 8)}),
        ("still-water", "Still water",
         _sparks(["#00e0c0", "#00e0c0", "#80ffff", "#ffffff"], order=nature.DROPS, drops=0.4),
         {"event": _jump(WATER, 5)}),
        ("sunflower", "Sunflower",
         _sparks(["#ffe060", "#ffe060", "#ff9010", "#ff3060", "#b040ff"], order=nature.SUNFLOWER),
         {"l2.speed": _range(SUN, -6, 40, 0.15, 0.6, attribute="elevation")}),
    ]
    return [_effect(key, name, _wave(list(_CALM[i]), angle=0.18, speed=0.03, base=CALM_LEVEL), top, bind,
                    event="throw" if "event" in bind else "none")
            for i, (key, name, top, bind) in enumerate(scenes)]


# ---- the first sketches (renders/render.py): denser and sharper than the two-layer ones above ----------------

def _noise(lid: str, colours: list, blend: str = "normal", **params) -> dict:
    return _layer("noise", lid, palette=colours, blend=blend, **params)


def _more(lid: str, colours: list, **params) -> dict:
    """A layer of sparks with an id of its own, for effects of three layers."""
    return {**_sparks(colours, **params), "id": lid}


def _sketches() -> list:
    white = ["#c8d0e0", "#ffffff"]
    return [
        _effect("neon-static", "Neon static",
                (["#606878", "#ffffff"], _layer("noise", "l1", speed=7, power=2.5, soft=0, dim=0.08)),
                _sparks(["#ff00c8", "#ff00c8", "#7a00ff", "#00e5ff"], rhythm=sparks.RANDOM_CLOCKS, rate=0.8, length=0.35,
                        density=0.25),
                {"l2.density": _range(OUT_TEMP, -15, 10, 0.4, 0.15)}),
        _effect("hearth", "Crackling hearth",
                (["#700800", "#c02000", "#ff3c00"],
                 _layer("noise", "l1", speed=4, power=2, soft=1, dim=0.15)),
                _sparks(["#ffb000", "#ffb000", "#ffd050", "#ffffc0"], rise=0.05, fall=0.3, density=0.12),
                {"l2.density": _range(BOILER, 0, 9, 0.05, 0.3)}),
        _effect("champagne", "Champagne",
                _wave(["#ff2a50", "#ff8a20"], scale=1.0, speed=0.1, base=0.25),
                [_sparks(["#ff2a50", "#ff2a50", "#ff8a20", "#ffd060"], rhythm=sparks.GOLDEN_CLOCKS, rate=0.2, length=1,
                         density=0.5),
                 _more("l3", ["#fff2d8", "#fff2d8"], rhythm=sparks.GOLDEN_CLOCKS, rate=2.3, length=0.05, density=0.03)],
                {"l3.density": _range(WIFI_CLIENTS, 5, 25, 0.01, 0.08)}),
        _effect("crests", "Crests",
                _wave(["#001060", "#002880"], base=0.15),
                [_layer("ripple", "l2", palette=["#001060", "#0070ff", "#00ffc0"], blend="max", sources=2, rings=4,
                        speed=0.6, cx=0.2, cy=0.25),
                 _more("l3", ["#ff30a0", "#ff30a0", "#ffffff", "#ffe000"], rhythm=sparks.SETS, rate=9, density=0.12,
                       follow=1)],
                {"l2.speed": _auto(WIFI_DOWN, 20, 0.2, 1.0)}),
        _effect("meadow", "Summer meadow",
                (["#002808", "#0a5a20"], _layer("noise", "l1", speed=2, power=2, soft=1, dim=0.3)),
                _sparks(["#80ff00", "#80ff00", "#e8ff30", "#ffd000"], rhythm=sparks.SYNC_CLOCKS, rate=1.1, length=0.2,
                        cycle=10, density=0.2),
                {"l2.rate": _range(ROOM_TEMP, 18, 27, 0.6, 2.0)}),
        {"key": "colour-storm", "item": {
            "name": "Colour storm", "brightness": 0.9, "event": "none", "colors": {"mode": "fixed", "palettes": ["rainbow"]},
            "layers": [_layer("noise", "l1", speed=5, power=4, soft=0, dim=0.04, three=1)],
            "bind": {"l1.speed": _auto(CPU, 30, 3, 10)}}},
        _effect("rainbow-swing", "Rainbow swing",
                _wave(["#ff0060", "#ff9000", "#00d0ff", "#6030ff", "#ff0060"], scale=1.3, speed=0.08, base=0.2),
                _sparks(["#ff0060", "#ff9000", "#00d0ff", "#6030ff", "#ff0060"], rhythm=sparks.RANDOM_CLOCKS, climb=1,
                        rate=0.8, length=0.45, density=0.45, tint="by height"),
                {"l2.rate": _auto(VPN_DOWN, 10, 0.5, 1.8)}),
        _effect("polar-curtain", "Polar curtain",
                _wave(["#003830", "#200850"], base=0.15),
                [_layer("aurora", "l2", blend="max"),
                 _more("l3", ["#ffffff", "#ffffff"], rhythm=sparks.SETS, rate=6, density=0.04, follow=1)],
                {"colors": {"sensor": {"entity": OUT_TEMP, "min": -15, "max": 25, "smooth": 30}}},
                colors={"mode": "blend", "palettes": [["#00c0d0", "#7020ff", "#ff20a0"], ["#00ff70", "#00c0d0", "#7020ff"]]}),
        _effect("whirlpool", "Whirlpool",
                _wave(["#200050", "#300868"], base=0.15),
                [_layer("spiral", "l2", palette=["#4000a0", "#9000ff", "#ff5080", "#ffd080"], blend="max", arms=3,
                        twist=1.3, width=1, speed=0.3),
                 _more("l3", ["#80d0ff", "#80d0ff", "#ffffff", "#ffc060"], rhythm=sparks.RANDOM_CLOCKS, rate=1.8,
                       length=0.25, density=0.18, follow=1)],
                {"l2.speed": _auto(VPN_DOWN, 10, 0.15, 1.0)}),
        {"key": "order-chaos", "item": {
            "name": "Order and chaos", "brightness": 0.9, "event": "none",
            "colors": {"mode": "fixed", "palettes": [["#000830", "#0040a0", "#00b090", "#f0f000", "#ff4000", "#ff0080"]]},
            "layers": [_layer("logistic", "l1", speed=6, swing=9, bands=0.5)],
            "bind": {"l1.speed": _range(OUT_HUMIDITY, 40, 100, 2, 10)}}},
        _effect("shockwaves", "Shockwaves",
                (["#040a28", "#102060"], _layer("noise", "l1", speed=3, power=2, soft=1, dim=0.5)),
                _layer("fireworks", "l2", palette=["#ff2020", "#ffb000", "#30ff60", "#20c0ff", "#e040ff"], blend="over",
                       rings=1, rate=0.8, power=0.55),
                {"l2.rate": _auto(POWER, 500, 0.3, 1.6), "event": _jump(POWER, 500)}, event="throw"),
        _effect("peppermint", "Peppermint",
                (["#ff0018", "#e8f4ff"], _layer("candy", "l1", count=6, angle=0.125, speed=0.18)),
                [_noise("l2", white, blend="multiply", speed=3, power=1.5, soft=1, dim=0.2),
                 _more("l3", ["#00ffd0", "#00ffd0", "#ffd000"], rhythm=sparks.SETS, rate=7, density=0.035)],
                {"l3.density": _range(OUT_HUMIDITY, 40, 100, 0.01, 0.1)}),
    ]


EFFECTS = _two_layers() + _scenes() + _sketches()
for _e in EFFECTS:  # an effect whose colours are those of its layers still needs one set of its own
    if _e["item"]["colors"]["palettes"] == [None]:
        _e["item"]["colors"]["palettes"] = ["aurora"]
