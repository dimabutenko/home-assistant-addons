"""Twinkly Garland add-on: API + web UI."""
import asyncio
import base64
import io
import json
import logging
import os
import re
import threading
import time
import uuid
import zipfile
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import channels, cleanup, compose, device, formula, hadata, layered, live, mqtt_bridge, palettes, rounds, scan

OPTIONS_PATH = Path(os.environ.get("OPTIONS_PATH", "/data/options.json"))
STATIC = Path(__file__).parent / "static"

log = logging.getLogger("twinkly")
logging.basicConfig(level=logging.INFO)


def options() -> dict:
    try:
        return json.loads(OPTIONS_PATH.read_text())
    except (OSError, ValueError):
        return {}


def devices() -> list:
    return options().get("devices", [])


def find_device(name: str) -> dict:
    for d in devices():
        if d["name"] == name:
            return d
    raise HTTPException(404, f"unknown device {name!r}")


# ---- start-up ----------------------------------------------------------

CLEANUP_RETRY_S = 300


def _resume(name: str) -> None:
    """A garland that was on when the add-on stopped gets a live scene again."""
    try:
        start_random([name], None, False)
    except Exception as exc:
        log.warning("%s: no live effect could be started: %s", name, getattr(exc, "detail", exc))


def _wipe_pending() -> None:
    waiting = cleanup.pending()
    for dev in devices():
        if dev["name"] in waiting:
            try:
                if cleanup.wipe(dev):
                    _resume(dev["name"])
            except Exception as exc:
                log.info("%s: the stored movies are erased later: %s", dev["name"], exc)


def _recover_rt():
    """If the add-on died while streaming, the device may be stuck in real-time mode: start a live scene again."""
    for dev in devices():
        try:
            with device.control_lock(dev["host"]), device.lock_for(dev["host"]):
                ci = device.connect(dev["host"])
                stuck = (device.retry(ci.get_mode).get("mode") == "rt" and dev["host"] not in device.live_hosts
                         and dev["host"] not in device.scanning_hosts)
                if stuck:
                    log.warning("%s was left in real-time mode", dev["name"])
                    device.retry(ci.set_mode, "off")
            if stuck:
                _resume(dev["name"])
        except Exception as exc:
            log.info("startup check of %s skipped: %s", dev["name"], exc)


def _startup():
    _wipe_pending()
    _recover_rt()


async def _cleanup_loop():
    loop = asyncio.get_running_loop()
    await loop.run_in_executor(None, _startup)
    while cleanup.pending():
        await asyncio.sleep(CLEANUP_RETRY_S)
        await loop.run_in_executor(None, _wipe_pending)


class _BridgeGlue:
    """What the MQTT bridge needs from this module."""

    def devices(self):
        return devices()

    def effect_names(self, dev: dict) -> list:
        scenes = [f["name"] for f in formula.load() if f.get("inputs")]
        scenes += [n for n in layered.names() if n not in scenes]
        return ["random"] + [f"live:{n}" for n in scenes]

    def play(self, effect: str, names: list):
        return api_play(PlayReq(effect=effect, devices=names))

    def changed(self):
        _drop_status_cache()


bridge = None


def _changed():
    """Effects, formulas or devices changed: the MQTT discovery (effect list) is republished."""
    if bridge is not None:
        bridge.changed()


@asynccontextmanager
async def lifespan(_app):
    global bridge
    try:
        cleanup.open_shapes()
    except Exception:
        log.exception("the saved effects could not be opened to all garlands")
    try:
        cleanup.remove_formulas()
    except Exception:
        log.exception("the removed formulas could not be deleted")
    try:
        formula.load()  # 0.22.0: the first start moves the inputs of the saved formulas into channels (after a backup of /data)
    except Exception:
        log.exception("the formulas could not be loaded (the move of the inputs to channels failed)")
    try:
        cleanup.upgrade([d["name"] for d in devices()])  # 0.31.0: stored effects and particle effects
    except Exception:
        log.exception("the upgrade from the stored effects failed")
    try:
        layered.seed_ready({f["name"] for f in formula.load()})
    except Exception:
        log.exception("the ready effects of the wizard could not be added")
    task = asyncio.create_task(_cleanup_loop())
    opts = options()
    if opts.get("mqtt_host"):
        try:
            bridge = mqtt_bridge.Bridge(_BridgeGlue(), opts)
            bridge.start()
        except Exception:
            log.exception("the MQTT bridge could not start")
            bridge = None
    else:
        log.info("MQTT is off (no mqtt_host in the options): the garlands are not shown in Home Assistant")
    yield
    task.cancel()
    if bridge is not None:
        bridge.stop()


app = FastAPI(title="Twinkly Garland", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC), name="static")


# ---- API: formula effects ---------------------------------------------------------------------

@app.get("/api/formulas")
def api_formulas():
    return {"items": formula.load(), "examples": formula.EXAMPLES, "reference": formula.REFERENCE}


class FormulaIn(BaseModel):
    name: str
    code: str
    params: list[dict] = []
    inputs: list[dict] = []
    mapping: str = "plane"
    shape: str = "any"  # any / wall / tree: which garlands live:random may put the scene on


class FormulaCheck(BaseModel):
    code: str
    params: list[dict] = []
    inputs: list[dict] = []


@app.post("/api/formulas/check")
def api_formula_check(req: FormulaCheck):
    """Compile only (no render): quick feedback while typing."""
    try:
        defs = formula.clean_params(req.params)
        inputs = formula.clean_inputs(req.inputs, {d["name"] for d in defs})
        formula.compile_formula(req.code, formula.all_names(defs, inputs))
        return {"ok": True}
    except formula.FormulaError as exc:
        return {"ok": False, "error": exc.msg, "line": exc.line}


# ---- API: Home Assistant data and live scenes -------------------------------------------------

@app.get("/api/ha/status")
def api_ha_status():
    if not hadata.available():
        return {"available": False, "error": "no access token: enable homeassistant_api for the add-on"}
    try:
        hadata._get("/")
        return {"available": True}
    except hadata.HAError as exc:
        return {"available": False, "error": str(exc)}


@app.get("/api/ha/entities")
def api_ha_entities(q: str = ""):
    try:
        return hadata.search(q)
    except hadata.HAError as exc:
        raise HTTPException(502, str(exc))


class HAReadReq(BaseModel):
    inputs: list[dict]  # [{"name": alias, "channel": channel id}]


def _expand_or_400(inputs: list) -> list:
    try:
        return channels.expand([{"name": str(i.get("name") or i.get("channel")), "channel": str(i.get("channel", ""))} for i in inputs])
    except channels.ChannelError as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/ha/read")
def api_ha_read(req: HAReadReq):
    """Current value of each channel (raw and mapped to 0..1)."""
    out = []
    for inp in _expand_or_400(req.inputs):
        try:
            raw, norm = hadata.read_input(inp)
            err = hadata.WATCHER.error(inp["entity"]) if raw is None and inp["entity"] else None
        except hadata.HAError as exc:
            raw, norm, err = None, None, str(exc)
        out.append({"name": inp["name"], "raw": raw, "value": None if norm is None else round(norm, 3), "error": err})
    return out


class HAHistoryReq(BaseModel):
    inputs: list[dict]  # [{"name": alias, "channel": channel id}]
    minutes: float = 30.0


@app.post("/api/ha/history")
def api_ha_history(req: HAHistoryReq):
    """The recent course of each channel (raw numbers, evenly spaced) for the charts of the editor."""
    minutes = max(5.0, min(1440.0, req.minutes))
    out, t1 = [], time.time()
    for inp in _expand_or_400(req.inputs):
        item = {"name": inp["name"], "t0": t1 - minutes * 60, "t1": t1}
        if not inp["entity"]:
            item["error"] = "the channel is not bound to an entity"
        elif inp.get("attribute"):
            item["error"] = "no history for attributes"
        else:
            try:
                pts = hadata.history_points(inp["entity"], minutes, inp.get("on_states", ()))
                vals = hadata.resample(pts, t1 - minutes * 60, t1, 900)
                item["values"] = [round(v, 4) for v in vals]
                if not vals:
                    item["error"] = "no history in this period"
            except hadata.HAError as exc:
                item["error"] = str(exc)
        out.append(item)
    return out


# ---- API: channels -------------------------------------------------------------------------------------------

def _users() -> dict:
    out = channels.usage(formula.load())
    for cid, used in layered.channel_users().items():
        out.setdefault(cid, {"scenes": []})["scenes"].extend(used)
    return out


@app.get("/api/channels")
def api_channels():
    formula.load()  # the first call after the update moves the old inputs into channels
    return {"items": channels.describe(_users()), "palettes": palettes.theme_names(), "pace_range": list(palettes.PACE_RANGE),
            "ha": hadata.available()}


class ChannelIn(BaseModel):
    name: str | None = None
    entity: str | None = None
    attribute: str | None = None
    min: float | None = None
    max: float | None = None
    smooth: float | None = None
    default: float | None = None
    auto: bool | None = None
    span: float | None = None
    kick: float | None = None
    on_states: list[str] | str | None = None
    source: str | None = None  # the system channels only: random / fixed / ha
    fixed: float | str | None = None


def _channel_call(fn, *args):
    try:
        return fn(*args)
    except (channels.ChannelError, formula.FormulaError) as exc:
        raise HTTPException(400, str(exc))


@app.post("/api/channels")
def api_channel_create(req: ChannelIn):
    return _channel_call(channels.create, req.model_dump(exclude_none=True))


@app.put("/api/channels/{cid}")
def api_channel_update(cid: str, req: ChannelIn):
    out = _channel_call(channels.update, cid, req.model_dump(exclude_none=True))
    _changed()
    return out


@app.delete("/api/channels/{cid}")
def api_channel_delete(cid: str):
    _channel_call(channels.delete, cid, _users())
    return {"deleted": cid}


class ChannelMerge(BaseModel):
    into: str


@app.post("/api/channels/{cid}/merge/preview")
def api_channel_merge_preview(cid: str, req: ChannelMerge):
    """What merging `cid` into another channel would change: which scenes are affected and which settings differ."""
    return _channel_call(channels.merge_preview, cid, req.into, _users())


@app.post("/api/channels/{cid}/merge")
def api_channel_merge(cid: str, req: ChannelMerge):
    _channel_call(channels.merge_preview, cid, req.into, _users())  # the checks
    items = channels.merge(cid, req.into, formula.load())
    _channel_call(formula.save, items)
    layered.move_channel(cid, req.into)
    _channel_call(channels.delete, cid, _users())
    _changed()
    return {"merged": cid, "into": req.into}


class AdoptReq(BaseModel):
    inputs: list[dict]


@app.post("/api/channels/adopt")
def api_channel_adopt(req: AdoptReq):
    """The inputs of an example with real channels (an existing one that behaves the same, or a new one)."""
    return {"inputs": _channel_call(channels.adopt, req.inputs)}


@app.get("/api/health")
def api_health():
    """Cheap check for the Supervisor watchdog (does not call Home Assistant or the garlands)."""
    return {"ok": True}


RANDOM_FOLLOW_S = 120  # a device that asks for `random` within this time after another one switched joins its round (theme, and the scene if it may play it)


def start_random(names: list, fps: float | None, restart: bool, skip: set = frozenset()) -> list:
    """One `random` round: every garland gets a scene meant for its shape (wall: "wall" or "any", tree: "tree" or "any"),
    the same scene where the pools allow it, and ALL of them one theme (palette and pace, see app/rounds.py)."""
    live_scenes = [f for f in formula.load() if f.get("inputs")] + layered.load()
    if not live_scenes:
        raise HTTPException(404, "no live scene is saved yet: save an effect in the Wizard tab or a formula with inputs")
    running = {n: device.live_hosts.get(find_device(n)["host"]) for n in names}
    now = time.time()
    # a round that another garland (not in this call) started a moment ago: the garlands of one room change together even
    # when the automation asks for them one by one
    recent = sorted((st for st in device.live_hosts.values() if st.in_round and st.started and now - st.started < RANDOM_FOLLOW_S
                     and st.dev["name"] not in names and st.thread.is_alive()), key=lambda st: st.started, reverse=True)
    avoid = {(st.round_theme or st.scene.theme)["palette"] for st in device.live_hosts.values()}
    rnd = rounds.plan(live_scenes, {n: device.device_shape(n) for n in names}, {n: running[n].name if running[n] else None for n in names},
                      [(st.name, st.round_theme) for st in recent], avoid, channels.theme_override(), skip=skip)
    out = []
    for g in rnd["groups"]:
        if g["error"]:
            out += [{"device": n, "error": g["error"]} for n in g["devices"]]
        elif g["kept"]:
            out += [{"device": n, "live": running[n].name, "fps": running[n].fps, "kept": True} for n in g["devices"] if running[n]]
        else:
            out += start_live(g["scene"], g["devices"], fps, restart, theme=rnd["theme"], in_round=True)
    return out


def start_live(scene_name: str, names: list, fps: float | None = None, restart: bool = False,
               theme: dict | None = None, in_round: bool = False) -> list:
    """Start the formula `scene_name` as a live scene on the devices. A running one on the same device is replaced,
    unless it already plays the same scene (then it just keeps running, so a periodic call does not restart it).
    `fps` None = the setting of each device. `random` starts a round (start_random). `theme` is the palette and pace
    of the round (None = the default theme, as for a scene started by name)."""
    if scene_name == "random":
        return start_random(names, fps, restart)
    spec = formula.get(scene_name)
    wizard = layered.get(scene_name) if spec is None else None
    if spec is None and wizard is None:
        raise HTTPException(404, f"unknown effect {scene_name!r}: save it first (Library or Formulas tab)")
    out = []
    for n in names:
        dev = find_device(n)
        dev_fps = fps if fps is not None else device.device_live_fps(n)
        # held from "what is playing" to "the new one plays": a second request (a double click, `random` of the automation,
        # Stop) waits and then sees the result of this one
        with device.control_lock(dev["host"]):
            running = device.live_hosts.get(dev["host"])
            if dev["host"] in device.scanning_hosts:
                out.append({"device": n, "error": "a position scan is running"})
                continue
            try:
                if running is not None and running.name == scene_name and not restart:
                    out.append({"device": n, "live": scene_name, "fps": running.fps, "kept": True})
                    continue
                if wizard is not None:
                    scene = layered.LayeredScene(wizard, device.render_layout(dev, wizard["mapping"]))
                else:
                    layout = device.render_layout(dev, spec.get("mapping", "plane"))
                    scene = live.LiveScene(spec, layout, {}, theme=theme or channels.theme_override())  # built first (it fetches history), while the old scene keeps playing
                stream = live.LiveStream(dev, scene, scene_name, dev_fps, in_round)
                stream.round_theme = theme  # a wizard effect has its own colours, the round keeps its theme for the next garland
                stream.start()
                out.append({"device": n, "live": scene_name, "fps": stream.fps})
            except HTTPException:
                raise
            except (formula.FormulaError, ValueError) as exc:
                out.append({"device": n, "error": str(exc)})
            except Exception as exc:
                out.append({"device": n, "error": f"cannot start the live scene: {exc}"})
    _drop_status_cache()
    return out


class LivePlay(BaseModel):
    scene: str  # a saved formula name, or "random"
    devices: list[str] = []
    fps: float | None = None  # None = the "Live frames a second" setting of the device
    restart: bool = False  # start again even if this scene is already playing (e.g. after editing it)


@app.post("/api/live/play")
def api_live_play(req: LivePlay):
    names = req.devices or [d["name"] for d in devices()]
    out = start_live(req.scene, names, req.fps, req.restart)
    if not any("live" in o for o in out):
        raise HTTPException(502, out)
    return out


@app.post("/api/live/next")
def api_live_next():
    """The "Next effect" button: a new round on every garland that is playing, with other scenes than the ones shown now."""
    playing = {d["name"]: st.name for d in devices() if (st := device.live_hosts.get(d["host"])) and st.thread.is_alive()}
    if not playing:
        raise HTTPException(409, "nothing is playing: start an effect first")
    out = start_random(list(playing), None, True, skip=set(playing.values()))
    if not any("live" in o for o in out):
        raise HTTPException(502, out)
    return out


class LiveStop(BaseModel):
    devices: list[str] = []


@app.post("/api/live/stop")
def api_live_stop(req: LiveStop):
    names = req.devices or [d["name"] for d in devices()]
    stopped = [n for n in names if live.stop_for(find_device(n))]
    _drop_status_cache()
    return {"stopped": stopped}


@app.get("/api/live/status")
def api_live_status():
    return [st.status() for st in list(device.live_hosts.values())]


_live: dict = {}
_live_lock = threading.Lock()
LIVE_IDLE_S = 30


class LiveStart(BaseModel):
    device: str
    formula: dict
    params: dict = {}
    replay: dict | None = None  # {"hours": 24, "seconds": 90}: play the history back instead of the current values


@app.post("/api/live/preview/start")
def api_live_preview_start(req: LiveStart):
    """A live preview in the browser: frames computed on request from the current Home Assistant values."""
    dev = find_device(req.device)
    layout = device.render_layout(dev, req.formula.get("mapping", "plane"))  # what the scene is computed on
    shown = device.render_layout(dev)                                       # where the LEDs really are: the picture is drawn there
    replay = None
    try:
        if req.replay is not None:
            spec = formula.validate_item({"name": "live", **req.formula})
            hours = max(1.0, min(168.0, float(req.replay.get("hours", 24))))
            replay = hadata.ReplaySource(formula.expand_inputs(spec), hours, float(req.replay.get("seconds", 90)))
            scene = live.LiveScene(req.formula, layout, req.params, source=replay, history=replay.history, theme=channels.theme_override())
        else:
            scene = live.LiveScene(req.formula, layout, req.params, theme=channels.theme_override())
    except hadata.HAError as exc:
        raise HTTPException(502, str(exc))
    except (formula.FormulaError, ValueError) as exc:
        raise HTTPException(400, str(exc))
    sid = _new_session(scene, replay)
    return {"id": sid, "layout": [[p["x"], p["y"]] for p in shown], "ha": hadata.available(),
            "replay_missing": replay.missing if replay else []}


@app.get("/api/live/preview/{sid}/frame")
def api_live_preview_frame(sid: str):
    s = _live.get(sid)
    if s is None:
        raise HTTPException(404, "the live preview expired")
    s["touched"] = time.time()
    with s["lock"]:
        try:
            frame = s["scene"].frame()
        except formula.FormulaError as exc:
            raise HTTPException(400, str(exc))
        out = {"frame": base64.b64encode(frame).decode(), "values": s["scene"].values()}
        if s.get("replay") is not None:
            out["replay"] = {"pos": round(s["replay"].pos(), 4), "at": round(s["replay"].at())}
        return out


class LiveManual(BaseModel):
    name: str
    value: float | None = None  # 0..1 by hand, null = back to the sensor
    kick: bool = False          # fire an event of this input


@app.post("/api/live/preview/{sid}/manual")
def api_live_preview_manual(sid: str, req: LiveManual):
    s = _live.get(sid)
    if s is None:
        raise HTTPException(404, "the live preview expired")
    s["touched"] = time.time()
    scene = s["scene"]
    if req.name not in scene.trk:
        raise HTTPException(404, f"unknown input {req.name!r}")
    with s["lock"]:
        if req.kick:
            scene.fire(req.name)
        else:
            scene.set_manual(req.name, req.value)
    return {"ok": True}


@app.post("/api/live/preview/{sid}/stop")
def api_live_preview_stop(sid: str):
    with _live_lock:
        _live.pop(sid, None)
    return {"stopped": True}


def _new_session(scene, replay=None) -> str:
    """A browser preview: the frames, manual values and stop go through the api/live/preview calls."""
    sid = uuid.uuid4().hex[:12]
    with _live_lock:
        for k in [k for k, v in _live.items() if time.time() - v["touched"] > LIVE_IDLE_S]:
            _live.pop(k, None)
        _live[sid] = {"scene": scene, "touched": time.time(), "lock": threading.Lock(), "replay": replay}
    return sid


# ---- API: the effect wizard ------------------------------------------------------------------------------------

WIZARD_ERRORS = (channels.ChannelError, formula.FormulaError, ValueError, TypeError, KeyError)


def _wizard_call(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except hadata.HAError as exc:
        raise HTTPException(502, str(exc))
    except WIZARD_ERRORS as exc:
        raise HTTPException(400, str(exc))


@app.get("/api/wizard")
def api_wizard():
    formula.load()  # the channels of the old inputs exist before they are read
    return {"items": _wizard_call(layered.load), "types": layered.TYPES, "palettes": palettes.listing(), "blends": compose.BLENDS,
            "masks": compose.MASKS, "max_layers": layered.MAX_LAYERS, "ha": hadata.available(),
            "shapes": {d["name"]: device.device_shape(d["name"]) for d in devices()}}


class WizardItem(BaseModel):
    device: str
    item: dict


class WizardSave(BaseModel):
    item: dict
    orig: str | None = None


@app.put("/api/wizard")
def api_wizard_save(req: WizardSave):
    """Save one effect; {"ask": [...]} means a sensor shared with others was changed and nothing is saved yet."""
    name = str(req.item.get("name", "")).strip()
    if name == "random" or name in {f["name"] for f in formula.load()}:
        raise HTTPException(400, f"the name {name!r} is taken by a formula")
    out = _wizard_call(layered.save, req.item, req.orig, _users())
    if "item" in out:
        _changed()
    return out


@app.delete("/api/wizard/{name}")
def api_wizard_delete(name: str):
    layered.delete(name)
    _changed()
    return {"deleted": name}


@app.post("/api/wizard/preview/start")
def api_wizard_preview_start(req: WizardItem):
    dev = find_device(req.device)
    mapping = str(req.item.get("mapping", "plane"))
    layout = device.render_layout(dev, mapping)  # what the effect is computed on
    shown = device.render_layout(dev)            # where the LEDs really are
    scene = _wizard_call(layered.LayeredScene, req.item, layout)
    return {"id": _new_session(scene), "layout": [[p["x"], p["y"]] for p in shown]}


@app.post("/api/wizard/preview/{sid}/update")
def api_wizard_preview_update(sid: str, item: dict):
    s = _live.get(sid)
    if s is None or not isinstance(s["scene"], layered.LayeredScene):
        raise HTTPException(404, "the live preview expired")
    s["touched"] = time.time()
    with s["lock"]:
        _wizard_call(s["scene"].apply, item)
    return {"ok": True}


class WizardClips(BaseModel):
    device: str
    items: list[dict]


@app.post("/api/wizard/clips")
def api_wizard_clips(req: WizardClips):
    """Short loops for the thumbnails (the gallery, the random variations)."""
    if len(req.items) > 24:
        raise HTTPException(400, "at most 24 thumbnails at a time")
    dev = find_device(req.device)
    shown = device.render_layout(dev)
    clips = []
    for item in req.items:
        layout = device.render_layout(dev, str(item.get("mapping", "plane")))
        clips.append(_b64(_wizard_call(layered.clip, item, layout)))
    return {"layout": [[p["x"], p["y"]] for p in shown], "fps": 10, "clips": clips}


@app.post("/api/wizard/variations")
def api_wizard_variations(item: dict):
    return {"items": _wizard_call(layered.variations, item)}


class WizardFormula(BaseModel):
    item: dict
    layer: int = 0
    name: str | None = None  # given: save it in the Formulas tab under this name


@app.post("/api/wizard/formula")
def api_wizard_formula(req: WizardFormula):
    """A pattern layer as a formula (one way: the formula does not turn back into layers)."""
    if not 0 <= req.layer < len(req.item.get("layers") or []):
        raise HTTPException(400, "no such layer")
    out = _wizard_call(layered.to_formula, req.item, req.layer)
    if req.name is not None:
        name = req.name.strip()
        have = formula.load()
        if name in {f["name"] for f in have} | set(layered.names()):
            raise HTTPException(400, f"the name {name!r} is taken")
        inputs = [{"name": alias, "channel": _wizard_call(channels.ensure, sensor)} for alias, sensor in out["inputs"]]
        _wizard_call(formula.save, have + [{"name": name, "code": out["code"], "params": out["params"], "inputs": inputs,
                                             "mapping": req.item.get("mapping", "plane")}])
        _changed()
    return {"code": out["code"], "notes": out["notes"], "inputs": [{"name": a, "entity": s["entity"]} for a, s in out["inputs"]]}


class SensorReq(BaseModel):
    sensor: dict


@app.post("/api/wizard/sensor")
def api_wizard_sensor(req: SensorReq):
    """The sensor picker: the value now, the last 30 minutes and where the effect would see a jump."""
    s = _wizard_call(layered.sensor_clean, req.sensor)
    state = hadata.WATCHER.get(s["entity"])
    raw = hadata.raw_value(state, s["attribute"], s["on_states"])
    out = {"value": raw, "unit": (state or {}).get("attributes", {}).get("unit_of_measurement", "") if not s["attribute"] else "",
           "error": hadata.WATCHER.error(s["entity"]), "points": [], "jumps": [], "lo": None, "hi": None}
    if s["attribute"]:
        out["note"] = "no history for an attribute"
    else:
        points = _wizard_call(hadata.history_points, s["entity"], 30.0, s["on_states"])
        out.update(layered.sensor_history(s, points, time.time()))
    return out


@app.put("/api/formulas")
def api_save_formulas(items: list[FormulaIn]):
    try:
        clean = [formula.validate_item(i.model_dump()) for i in items]
    except formula.FormulaError as exc:
        raise HTTPException(400, str(exc))
    names = {c["name"] for c in clean}
    taken = sorted(names & set(layered.names()))
    if taken:
        raise HTTPException(400, f"a wizard effect already has the name: {', '.join(taken)}")
    try:
        formula.save(clean)
    except formula.FormulaError as exc:
        raise HTTPException(400, str(exc))
    _changed()
    return {"saved": len(clean)}


@app.get("/api/palettes")
def api_palettes():
    return palettes.listing()


class PaletteIn(BaseModel):
    name: str
    stops: list[list]


@app.put("/api/palettes")
def api_save_palettes(items: list[PaletteIn], renamed_from: str = "", renamed_to: str = ""):
    try:
        palettes.save([i.model_dump() for i in items])
    except (ValueError, TypeError) as exc:
        raise HTTPException(400, str(exc))
    if renamed_from and renamed_to and renamed_from != renamed_to:  # the wizard effects keep their colours
        layered.rename_palette(renamed_from, renamed_to)
    return {"saved": len(items)}


class FormulaPreview(BaseModel):
    device: str
    formula: dict
    params: dict = {}


@app.post("/api/formulas/preview")
def api_formula_preview(req: FormulaPreview):
    """A 10 s loop of a formula with the default values of its inputs, played in the browser."""
    dev = find_device(req.device)
    layout = device.render_layout(dev, req.formula.get("mapping", "plane"))  # the layout it is computed on
    shown = device.render_layout(dev)                                       # where the LEDs really are: the picture is drawn there
    t0 = time.time()
    try:
        spec = formula.validate_item({"name": "preview", **req.formula})
        r = formula.render_spec(layout, req.params, spec)
    except (formula.FormulaError, ValueError) as exc:
        raise HTTPException(400, str(exc))
    shade = getattr(layout, "shade", None)
    frames = [formula.apply_shade(f, shade) for f in r.frames] if shade else r.frames
    return {"fps": r.fps, "layout": [[p["x"], p["y"]] for p in shown], "frames": _b64(frames),
            "render_ms": int((time.time() - t0) * 1000), "seam": _seam(frames)}


def _seam(frames: list) -> float:
    """Jump from the last frame to the first, relative to the usual change between frames (about 1 = seamless)."""
    def d(a, b):
        return sum(abs(x - y) for x, y in zip(a, b)) / len(a)
    if len(frames) < 3:
        return 0.0
    steps = [d(frames[i], frames[i + 1]) for i in range(len(frames) - 1)]
    avg = sum(steps) / len(steps)
    return round(d(frames[-1], frames[0]) / max(avg, 0.5), 2)


def _b64(frames: list) -> list:
    return [base64.b64encode(f).decode() for f in frames]


# ---- API: devices ---------------------------------------------------------------

def probe(dev: dict) -> dict:
    return {**_probe(dev), "shape": device.device_shape(dev["name"]), "shade": device.device_shade(dev["name"]), "live_fps": device.device_live_fps(dev["name"])}


def _probe(dev: dict) -> dict:
    info = {"name": dev["name"], "host": dev["host"], "online": False}
    if dev["host"] in device.scanning_hosts:
        return {**info, "online": True, "scanning": True, "aspect": device.device_aspect(dev["name"])}
    st = device.live_hosts.get(dev["host"])
    if st is not None:  # streaming: asking the device would only disturb the stream
        return {**info, "online": True, "mode": "rt", "live": st.status(), "aspect": device.device_aspect(dev["name"])}
    try:
        with device.lock_for(dev["host"]):
            ci = device.connect(dev["host"])
            info["firmware"] = device.retry(ci.firmware_version)["version"]
            info["mode"] = device.retry(ci.get_mode).get("mode")
            info["online"] = True
    except Exception as exc:
        info["error"] = type(exc).__name__
    info["aspect"] = device.device_aspect(dev["name"])
    return info


@app.get("/api/devices")
def api_devices():
    return [probe(d) for d in devices()]


_status_cache = {"t": 0.0, "data": None}
STATUS_TTL = 10  # s: the device is slow and polling it too often makes its logins collide


def _drop_status_cache():
    _status_cache["t"] = 0.0


@app.get("/api/status")
def api_status(fresh: bool = False):
    """Per device: online, mode and the running live scene."""
    if not fresh and _status_cache["data"] is not None and time.time() - _status_cache["t"] < STATUS_TTL:
        return _status_cache["data"]
    out = [probe(d) for d in devices()]
    _status_cache.update(t=time.time(), data=out)
    return out


@app.get("/api/live/frames")
def api_live_frames():
    """What every streaming garland was sent last (RGB per LED, in the order of the LEDs). Does not contact a device."""
    out = {}
    for d in devices():
        st = device.live_hosts.get(d["host"])
        frame = st.last_frame if st is not None else None
        if frame is not None:
            out[d["name"]] = {"scene": st.name, "frame": base64.b64encode(frame).decode()}
    return out


@app.get("/api/devices/{name}/view")
def api_device_view(name: str):
    """[x, y] of every LED as the garland hangs: the scanned layout in its real proportions (no effect mapping)."""
    pts = device.physical(device.get_layout(find_device(name)), device.device_aspect(name))
    return [[p["x"], p["y"]] for p in pts]


class DevSettings(BaseModel):
    aspect: float | None = None  # real width / height of the area the garland covers
    shape: str | None = None     # "wall" or "tree"
    shade: float | None = None   # tree: how much the far side is dimmed, 0..1
    live_fps: float | None = None  # frames a second of a live scene, 2..25


@app.put("/api/devices/{name}/settings")
def api_device_settings(name: str, req: DevSettings):
    find_device(name)
    if req.aspect is not None and not 0.2 <= req.aspect <= 6:
        raise HTTPException(400, "width / height must be between 0.2 and 6")
    if req.shape is not None and req.shape not in ("wall", "tree"):
        raise HTTPException(400, "shape must be wall or tree")
    changes = {}
    if "aspect" in req.model_fields_set:
        changes["aspect"] = req.aspect
    if req.shape is not None:
        changes["shape"] = req.shape
    if req.shade is not None:
        if not 0 <= req.shade <= 1:
            raise HTTPException(400, "shade must be between 0 and 1")
        changes["shade"] = req.shade
    if req.live_fps is not None:
        if not 2 <= req.live_fps <= 25:
            raise HTTPException(400, "frames a second must be between 2 and 25")
        changes["live_fps"] = req.live_fps
    device.save_device_settings(name, **changes)
    st = device.live_hosts.get(find_device(name)["host"])
    if st is not None and "live_fps" in changes:
        st.set_fps(changes["live_fps"])  # a running scene takes the new rate at once
    _drop_status_cache()
    return {"aspect": req.aspect, "shape": device.device_shape(name)}


@app.post("/api/devices/{name}/layout/refresh")
def api_layout_refresh(name: str):
    return {"leds": len(device.get_layout(find_device(name), refresh=True))}


class PlayReq(BaseModel):
    effect: str  # "random" or "live:<name>"
    devices: list[str] = []  # empty = every configured device


@app.post("/api/play")
def api_play(req: PlayReq):
    """Play an effect on the given devices: `live:<name>`, or `random` (a round: see start_random)."""
    _drop_status_cache()
    names = req.devices or [d["name"] for d in devices()]
    busy = [n for n in names if find_device(n)["host"] in device.scanning_hosts]  # a position scan owns the device
    names = [n for n in names if n not in busy]
    if not names:
        raise HTTPException(409, f"a position scan is running on {', '.join(busy)}")
    if req.effect == "random":
        out = start_live("random", names)
    elif req.effect.startswith("live:") and req.effect != "live:random":
        out = start_live(req.effect[5:], names)
    else:
        raise HTTPException(404, f"unknown effect {req.effect!r}: use \"random\" or \"live:<name>\"")
    out += [{"device": n, "error": "a position scan is running"} for n in busy]
    if not any("live" in o for o in out):
        # Lets callers (HA rest_command) detect failure and fall back.
        raise HTTPException(502, out)
    return out


# ---- API: position scan -----------------------------------------------------------------

DUMP_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
DUMP_NAME_RE = re.compile(r"^[a-z0-9_]{1,40}\.(png|json)$")
DUMP_KEEP = 4  # scans whose photos are kept


def _dump_dir(sid: str) -> Path:
    if not DUMP_ID_RE.match(sid):
        raise HTTPException(400, "bad scan id")
    return device.DATA_DIR / "scans" / sid


@app.put("/api/scan/dump/{sid}/{fname}")
async def api_scan_dump_put(sid: str, fname: str, request: Request):
    """Photos (and a small meta file) of a scan, kept so that a scan that went wrong can be examined."""
    if not DUMP_NAME_RE.match(fname):
        raise HTTPException(400, "bad file name")
    body = await request.body()
    if len(body) > 12_000_000:
        raise HTTPException(413, "file too large")
    d = _dump_dir(sid)
    d.mkdir(parents=True, exist_ok=True)
    (d / fname).write_bytes(body)
    root = d.parent
    for old in sorted((p for p in root.iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime, reverse=True)[DUMP_KEEP:]:
        for f in old.iterdir():
            f.unlink()
        old.rmdir()
    return {"saved": fname, "bytes": len(body)}


@app.get("/api/scan/dump")
def api_scan_dump_list():
    root = device.DATA_DIR / "scans"
    if not root.exists():
        return []
    out = []
    for p in sorted(root.iterdir(), reverse=True):
        if p.is_dir():
            fs = [f for f in p.iterdir() if f.is_file()]
            out.append({"id": p.name, "files": sorted(f.name for f in fs), "bytes": sum(f.stat().st_size for f in fs),
                        "time": datetime.fromtimestamp(max((f.stat().st_mtime for f in fs), default=p.stat().st_mtime)).strftime("%Y-%m-%d %H:%M:%S")})
    return out


@app.get("/api/scan/dump/{sid}/{fname}")
def api_scan_dump_get(sid: str, fname: str):
    if not DUMP_NAME_RE.match(fname):
        raise HTTPException(400, "bad file name")
    f = _dump_dir(sid) / fname
    if not f.is_file():
        raise HTTPException(404, "no such file")
    return FileResponse(f)


@app.get("/api/scan/dump/{zipname}")
def api_scan_dump_zip(zipname: str):
    """All files of one kept scan as a zip (open it in the browser to save it)."""
    if not zipname.endswith(".zip"):
        raise HTTPException(404, "no such file")
    d = _dump_dir(zipname[:-4])
    if not d.is_dir():
        raise HTTPException(404, "no such scan")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:  # the PNGs are compressed already
        for f in sorted(d.iterdir()):
            if f.is_file():
                z.write(f, f.name)
    return Response(buf.getvalue(), media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="{zipname}"'})


@app.get("/api/devices/{name}/layout")
def api_layout(name: str):
    return [[p["x"], p["y"]] for p in device.get_layout(find_device(name))]


class ScanStart(BaseModel):
    device: str


@app.post("/api/scan/start")
def api_scan_start(req: ScanStart):
    try:
        return scan.start(find_device(req.device))
    except RuntimeError as exc:
        raise HTTPException(409, str(exc))
    except Exception as exc:
        raise HTTPException(502, f"cannot start the scan: {exc}")


class ScanPattern(BaseModel):
    kind: str
    bit: int = 0
    leds: list[int] = []
    level: int = 200
    channels: list[list[int]] = []  # kind "rgb": LEDs lit in red, green, blue


@app.post("/api/scan/pattern")
def api_scan_pattern(req: ScanPattern):
    try:
        return scan.pattern(req.kind, req.bit, req.leds, req.level, req.channels)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(409, str(exc))


class ScanSequence(BaseModel):
    steps: list[ScanPattern]
    slot_ms: int = 240
    lead_ms: int = 700


@app.post("/api/scan/sequence")
def api_scan_sequence(req: ScanSequence):
    """Plays patterns one after the other by itself (the page films them): every `slot_ms`, the first after `lead_ms`."""
    try:
        return scan.play([st.model_dump() for st in req.steps], req.slot_ms, req.lead_ms)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(409, str(exc))


@app.post("/api/scan/stop")
def api_scan_stop():
    return scan.stop()


@app.get("/api/scan/state")
def api_scan_state():
    return scan.state()


@app.get("/api/devices/{name}/layout/backups")
def api_layout_backups(name: str):
    return scan.list_backups(find_device(name))


class ScanRestore(BaseModel):
    device: str
    backup: str


@app.post("/api/scan/restore")
def api_scan_restore(req: ScanRestore):
    try:
        return scan.restore_layout(find_device(req.device), req.backup)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(400, str(exc))
    except Exception as exc:
        raise HTTPException(502, f"cannot write the layout: {exc}")


class ScanNote(BaseModel):
    text: str


@app.post("/api/scan/note")
def api_scan_note(req: ScanNote):
    """A line from the page into the add-on log (what the camera measured), so that it can be read without the phone."""
    scan.log.info("page: %s", " ".join(req.text[:900].split()))
    return {"ok": True}


class ScanApply(BaseModel):
    device: str
    coordinates: list[dict]
    scan_type: str = "flat"  # flat | tree | tree-fb
    hidden: list[int] = []     # a tree seen from one side: the LEDs the camera did not see (so on the far side)


@app.post("/api/scan/apply")
def api_scan_apply(req: ScanApply):
    try:
        return scan.apply_layout(find_device(req.device), req.coordinates, req.scan_type, req.hidden)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(400, str(exc))
    except Exception as exc:
        raise HTTPException(502, f"cannot write the layout: {exc}")


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")
