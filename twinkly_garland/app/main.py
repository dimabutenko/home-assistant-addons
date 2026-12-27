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
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, RedirectResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import ahead, cleanup, compose, device, formula, hadata, layered, live, mqtt_bridge, palettes, picked, rounds, scan, sensors, timing, tryon, variations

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

def _resume(name: str) -> None:
    """A garland that was on when the add-on stopped gets a live scene again."""
    try:
        start_random([name], None, False)
    except Exception as exc:
        log.warning("%s: no live effect could be started: %s", name, getattr(exc, "detail", exc))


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


class _BridgeGlue:
    """What the MQTT bridge needs from this module."""

    def devices(self):
        return devices()

    def effect_names(self, dev: dict) -> list:
        return ["random"] + [f"live:{n}" for n in layered.names()]

    def play(self, effect: str, names: list):
        return api_play(PlayReq(effect=effect, devices=names))

    def changed(self):
        _drop_status_cache()


bridge = None


def _changed():
    """Effects or devices changed: the MQTT discovery (effect list) is republished, missing thumbnails are made."""
    ahead.poke()
    if bridge is not None:
        bridge.changed()


@asynccontextmanager
async def lifespan(_app):
    global bridge
    try:
        cleanup.inline_channels()  # 0.40.0
        cleanup.remove_old_files()
    except Exception:
        log.exception("the upgrade of the stored data failed")
    try:
        layered.seed_ready()
    except Exception:
        log.exception("the ready effects of the wizard could not be added")
    try:
        picked.load()  # 1.1.0: the first list of picked sensors, from the effects
    except Exception:
        log.exception("the list of picked sensors could not be made")
    task = asyncio.create_task(asyncio.to_thread(_recover_rt))
    ahead.start(devices)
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
    await asyncio.to_thread(ahead.stop)
    await asyncio.to_thread(tryon.stop)  # the garlands get back what they did before
    if bridge is not None:
        bridge.stop()


HASHED = re.compile(r"[\\/](?:(?:main|chunk|styles)-|media[\\/][^\\/]+-)[\w-]{8}\.\w+$")  # names `ng build` gives: new contents, new name


class WebFiles(StaticFiles):
    """The built page: a file with a hash in its name is kept by the browser, any other is checked on every load."""

    def file_response(self, full_path, *args, **kwargs):
        response = super().file_response(full_path, *args, **kwargs)
        kept = HASHED.search(str(full_path))
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable" if kept else "no-cache"
        return response


app = FastAPI(title="Twinkly Garland", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC), name="static")
WEB = Path(__file__).parent / "web"  # the web page (web/), built into the image; mounted at the end of this file


# ---- API: Home Assistant data and live scenes -------------------------------------------------

@app.get("/api/ha/entities")
def api_ha_entities(q: str = "", limit: int = Query(30, ge=0)):  # 0: all
    try:
        return hadata.search(q, limit)
    except hadata.HAError as exc:
        raise HTTPException(502, str(exc))


@app.get("/api/sensors/stats")
def api_sensor_stats():
    try:
        return hadata.stats()
    except hadata.HAError as exc:
        raise HTTPException(502, str(exc))


@app.get("/api/sensors/picked")
def api_picked():
    return picked.load()


class PickedChange(BaseModel):
    add: list[str] = []
    remove: list[str] = []


@app.post("/api/sensors/picked")
def api_picked_change(req: PickedChange):
    try:
        return picked.change(req.add, req.remove)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@app.get("/api/health")
def api_health():
    """Cheap check for the Supervisor watchdog (does not call Home Assistant or the garlands)."""
    return {"ok": True}


RANDOM_FOLLOW_S = 120  # a device that asks for `random` within this time after another one switched gets its effect, if it may play it


@timing.watch("random round")
def start_random(names: list, fps: float | None, restart: bool, skip: set = frozenset()) -> list:
    """One `random` round: every garland gets an effect meant for its shape (wall: "wall" or "any", tree: "tree" or "any"),
    the same effect where the pools allow it (app/rounds.py)."""
    effects = layered.load()
    if not effects:
        raise HTTPException(404, "no effect is saved yet: save one in the Library")
    with timing.step("try-on check"):
        held = [n for n in names if tryon.command(find_device(n)["host"], "effect", "random", fps)]
    kept = [{"device": n, "live": "random", "held": True} for n in held]
    names = [n for n in names if n not in held]
    if not names:
        return kept
    running = {n: device.live_hosts.get(find_device(n)["host"]) for n in names}
    now = time.time()
    # a round that another garland (not in this call) started a moment ago: the garlands of one room change together even
    # when the automation asks for them one by one
    recent = sorted((st for st in device.live_hosts.values() if st.in_round and st.started and now - st.started < RANDOM_FOLLOW_S
                     and st.dev["name"] not in names and st.thread.is_alive()), key=lambda st: st.started, reverse=True)
    rnd = rounds.plan(effects, {n: device.device_shape(n) for n in names}, {n: running[n].name if running[n] else None for n in names},
                      [st.name for st in recent], skip=skip)
    out = []
    for g in rnd["groups"]:
        if g["error"]:
            out += [{"device": n, "error": g["error"]} for n in g["devices"]]
        elif g["kept"]:
            out += [{"device": n, "live": running[n].name, "fps": running[n].fps, "kept": True} for n in g["devices"] if running[n]]
        else:
            out += start_live(g["scene"], g["devices"], fps, restart, in_round=True)
    return out + kept


@timing.watch("effect start")
def start_live(effect: str, names: list, fps: float | None = None, restart: bool = False, in_round: bool = False) -> list:
    """Start the saved effect `effect` as a live stream on the devices. A running one on the same device is replaced,
    unless it already plays the same effect (then it just keeps running, so a periodic call does not restart it).
    `fps` None = the setting of each device. `random` starts a round (start_random)."""
    if effect == "random":
        return start_random(names, fps, restart)
    item = layered.get(effect)
    if item is None:
        raise HTTPException(404, f"unknown effect {effect!r}: save it in the Library first")
    out = []
    for n in names:
        dev = find_device(n)
        dev_fps = fps if fps is not None else device.device_live_fps(n)
        # held from "what is playing" to "the new one plays": a second request (a double click, `random` of the automation,
        # Stop) waits and then sees the result of this one
        with timing.locked(device.control_lock(dev["host"]), f"{n}: control lock"):
            if tryon.command(dev["host"], "effect", effect, fps):  # in try-on: kept for the end, a success for the caller
                out.append({"device": n, "live": effect, "held": True})
                continue
            running = device.live_hosts.get(dev["host"])
            if dev["host"] in device.scanning_hosts:
                out.append({"device": n, "error": "a position scan is running"})
                continue
            try:
                if running is not None and running.name == effect and not restart:
                    out.append({"device": n, "live": effect, "fps": running.fps, "kept": True})
                    continue
                # built first (it fetches history), while the old effect keeps playing
                with timing.step(f"{n}: layout"):
                    layout = device.render_layout(dev)
                with timing.step(f"{n}: scene {effect!r}"):
                    scene = layered.LayeredScene(item, layout)
                stream = live.LiveStream(dev, scene, effect, dev_fps, in_round)
                stream.start()
                out.append({"device": n, "live": effect, "fps": stream.fps})
            except HTTPException:
                raise
            except (formula.FormulaError, ValueError) as exc:
                out.append({"device": n, "error": str(exc)})
            except Exception as exc:
                out.append({"device": n, "error": f"cannot start the live effect: {exc}"})
    _drop_status_cache()
    return out


class LivePlay(BaseModel):
    scene: str  # the name of a saved effect, or "random"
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
    held = [{"device": d["name"], "live": "random", "held": True} for d in devices() if tryon.command(d["host"], "next")]
    skip = {o["device"] for o in held}
    playing = {d["name"]: st.name for d in devices()
               if d["name"] not in skip and (st := device.live_hosts.get(d["host"])) and st.thread.is_alive()}
    if not playing:
        if held:
            return held
        raise HTTPException(409, "nothing is playing: start an effect first")
    out = start_random(list(playing), None, True, skip=set(playing.values())) + held
    if not any("live" in o for o in out):
        raise HTTPException(502, out)
    return out


class LiveStop(BaseModel):
    devices: list[str] = []


@app.post("/api/live/stop")
def api_live_stop(req: LiveStop):
    names = req.devices or [d["name"] for d in devices()]
    def stop(dev: dict) -> bool:
        with device.control_lock(dev["host"]):  # no try-on may start between the question and the stop
            return tryon.command(dev["host"], "stop") or live.stop_for(dev)

    stopped = [n for n in names if stop(find_device(n))]
    _drop_status_cache()
    return {"stopped": stopped}


_live: dict = {}
_live_lock = threading.Lock()
LIVE_IDLE_S = 30


def _preview_line(s: dict) -> str:
    """The next frame of a preview, one line of JSON."""
    with s["lock"]:
        frame = s["scene"].frame()
        return json.dumps({"frame": base64.b64encode(frame).decode(), "values": s["scene"].values()}) + "\n"


@app.get("/api/live/preview/{sid}/stream")
async def api_live_preview_stream(sid: str):
    """The frames of a preview as they are made, at the frame rate of the garland: one long answer, so the rate does not
    depend on how far away the browser is. Nothing is made ahead: a change of the settings shows in the next frame."""
    s = _live.get(sid)
    if s is None:
        raise HTTPException(404, "the live preview expired")
    mine = s["stream"] = object()  # a newer stream of the same preview takes over

    async def lines():
        clock = asyncio.get_running_loop().time
        due = clock()
        while _live.get(sid) is s and s["stream"] is mine:
            s["touched"] = time.time()
            try:
                line = await asyncio.to_thread(_preview_line, s)
            except formula.FormulaError as exc:
                yield json.dumps({"error": str(exc)}) + "\n"
                return
            except Exception as exc:  # said to the page, not only to the log
                log.exception("the live preview failed")
                yield json.dumps({"error": f"the effect failed: {exc}"}) + "\n"
                return
            yield line
            due = max(due + 1 / s["fps"], clock())  # by a schedule; after a stall start anew
            await asyncio.sleep(due - clock())

    # not a type that Home Assistant ingress compresses: compression would hold the frames back
    return StreamingResponse(lines(), media_type="application/octet-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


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


def _new_session(scene, fps: float) -> str:
    """A browser preview: the frames, manual values and stop go through the api/live/preview calls."""
    sid = uuid.uuid4().hex[:12]
    with _live_lock:
        for k in [k for k, v in _live.items() if time.time() - v["touched"] > LIVE_IDLE_S]:
            _live.pop(k, None)
        _live[sid] = {"scene": scene, "fps": fps, "stream": None, "touched": time.time(), "lock": threading.Lock()}
    return sid


# ---- API: try-on, the effect of the editor on the garlands ------------------------------------------------------

class _Player:
    """What the try-on needs from this module at its end."""

    def start_live(self, *args, **kwargs):
        return start_live(*args, **kwargs)

    def start_random(self, *args, **kwargs):
        return start_random(*args, **kwargs)

    def changed(self):
        _drop_status_cache()


tryon.player = _Player()


def _tryon_call(fn, *args):
    try:
        return fn(*args)
    except tryon.Expired as exc:
        raise HTTPException(404, str(exc))
    except KeyError as exc:
        raise HTTPException(404, f"unknown input {exc}")
    except WIZARD_ERRORS as exc:
        raise HTTPException(400, str(exc))


class TryStart(BaseModel):
    item: dict  # the effect as it is in the editor
    devices: list[str] = []  # empty = every configured device


@app.post("/api/tryon/start")
def api_tryon_start(req: TryStart):
    devs = [find_device(n) for n in req.devices] if req.devices else devices()
    out = _wizard_call(tryon.start, devs, req.item)
    if out["id"] is None:
        raise HTTPException(502, out["devices"])
    return out


@app.post("/api/tryon/{sid}/update")
def api_tryon_update(sid: str, item: dict):
    _tryon_call(tryon.update, sid, item)
    return {"ok": True}


@app.post("/api/tryon/{sid}/manual")
def api_tryon_manual(sid: str, req: LiveManual):
    _tryon_call(tryon.manual, sid, req.name, req.value, req.kick)
    return {"ok": True}


@app.post("/api/tryon/{sid}/heartbeat")
def api_tryon_heartbeat(sid: str):
    return _tryon_call(tryon.heartbeat, sid)


@app.post("/api/tryon/{sid}/stop")
def api_tryon_stop(sid: str):
    return {"stopped": tryon.stop(sid)}


# ---- API: the effect wizard ------------------------------------------------------------------------------------

WIZARD_ERRORS = (sensors.SensorError, formula.FormulaError, ValueError, TypeError, KeyError)


def _wizard_call(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except hadata.HAError as exc:
        raise HTTPException(502, str(exc))
    except WIZARD_ERRORS as exc:
        raise HTTPException(400, str(exc))


@app.get("/api/wizard")
def api_wizard():
    return {"items": _wizard_call(layered.load), "templates": layered.templates(), "types": layered.TYPES, "palettes": palettes.listing(), "blends": compose.BLENDS,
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
    """Save one effect."""
    name = str(req.item.get("name", "")).strip()
    if name == "random":
        raise HTTPException(400, f"the name {name!r} is taken")
    item = _wizard_call(layered.save, req.item, req.orig)
    _changed()
    return {"item": item}


@app.delete("/api/wizard/{name}")
def api_wizard_delete(name: str):
    layered.delete(name)
    _changed()
    return {"deleted": name}


@app.post("/api/wizard/preview/start")
def api_wizard_preview_start(req: WizardItem):
    dev = find_device(req.device)
    layout = device.render_layout(dev)  # where the LEDs really are; the scene maps it for every layer
    scene = _wizard_call(layered.LayeredScene, req.item, layout)
    return {"id": _new_session(scene, device.device_live_fps(dev["name"])), "layout": [[p["x"], p["y"]] for p in layout]}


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


def _clip_base(name: str) -> tuple:
    layout = device.render_layout(find_device(name))
    return layout, layered.layout_key(layout), [[p["x"], p["y"]] for p in layout]


@app.post("/api/wizard/clips")
def api_wizard_clips(req: WizardClips):
    """Short loops for the thumbnails (the gallery, the random variations)."""
    if len(req.items) > 24:
        raise HTTPException(400, "at most 24 thumbnails at a time")
    layout, base, points = _clip_base(req.device)
    clips, keys = [], []
    for item in req.items:
        frames, key = _wizard_call(layered.clip_cached, item, layout, base)
        clips.append(layered.clip_wire(frames))
        keys.append(key)
    return {"layout": points, "fps": 10, "clips": clips, "keys": keys}


@app.post("/api/wizard/clips/keys")
def api_wizard_clip_keys(req: WizardClips):
    """What the page needs to find the thumbnails it has kept: nothing is computed."""
    if len(req.items) > layered.CLIP_DISK_MAX:
        raise HTTPException(400, "too many effects at once")
    _layout, base, points = _clip_base(req.device)
    return {"layout": points, "fps": 10, "keys": [_wizard_call(layered.clip_key, item, base) for item in req.items]}


class WizardVariations(BaseModel):
    item: dict
    device: str | None = None
    level: str = "remix"
    locks: list[str] = []
    seed: int | None = None


@app.post("/api/wizard/variations")
def api_wizard_variations(req: WizardVariations):
    """Random variants of an effect; "more like this" is the same request with a variant as the item."""
    layout = device.render_layout(find_device(req.device)) if req.device else None
    return {"items": _wizard_call(variations.variations, req.item, level=req.level, locks=req.locks, seed=req.seed, layout=layout)}


class SensorReq(BaseModel):
    sensor: dict


@app.post("/api/wizard/sensor")
def api_wizard_sensor(req: SensorReq):
    """The sensor picker: the value now, the last 30 minutes and where the effect would see a jump."""
    s = _wizard_call(layered.sensor_clean, req.sensor)
    hadata.WATCHER.prime([s["entity"]])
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
    ahead.poke()
    return {"saved": len(items)}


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
        return {**info, "online": True, "mode": "rt", "live": st.status(), "tryon": tryon.holds(dev["host"]),
                "aspect": device.device_aspect(dev["name"])}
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


_status_cache = {"t": 0.0, "data": None}
STATUS_TTL = 10  # s: the device is slow and polling it too often makes its logins collide


def _drop_status_cache():
    _status_cache["t"] = 0.0


@app.get("/api/status")
def api_status(fresh: bool = False):
    """Per device: online, mode and the running live scene."""
    if not fresh and _status_cache["data"] is not None and time.time() - _status_cache["t"] < STATUS_TTL:
        return _status_cache["data"]
    devs = devices()
    with ThreadPoolExecutor(max_workers=max(1, len(devs))) as pool:  # an offline garland takes seconds: ask all at once
        out = list(pool.map(probe, devs))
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


class CommonSettings(BaseModel):
    crossfade: float  # seconds one live effect flows into the next one, 0..10


@app.get("/api/settings")
def api_settings():
    """What is set for all garlands at once."""
    return {"crossfade": device.crossfade_seconds()}


@app.put("/api/settings")
def api_save_settings(req: CommonSettings):
    if not 0 <= req.crossfade <= device.CROSSFADE_MAX:
        raise HTTPException(400, "the change of effects must take between 0 and 10 seconds")
    device.save_crossfade(req.crossfade)
    return api_settings()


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
    ahead.poke()
    st = device.live_hosts.get(find_device(name)["host"])
    if st is not None and "live_fps" in changes:
        st.set_fps(changes["live_fps"])  # a running scene takes the new rate at once
    _drop_status_cache()
    return {"aspect": req.aspect, "shape": device.device_shape(name)}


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


@app.get("/api/devices/{name}/layout/backups")
def api_layout_backups(name: str):
    return scan.list_backups(find_device(name))


class ScanRestore(BaseModel):
    device: str
    backup: str


@app.post("/api/scan/restore")
def api_scan_restore(req: ScanRestore):
    try:
        done = scan.restore_layout(find_device(req.device), req.backup)
        ahead.poke()
        return done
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
        done = scan.apply_layout(find_device(req.device), req.coordinates, req.scan_type, req.hidden)
        ahead.poke()
        return done
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(400, str(exc))
    except Exception as exc:
        raise HTTPException(502, f"cannot write the layout: {exc}")


if WEB.is_dir():  # after every route of the API: a mount at "/" takes all that is left
    @app.get("/")
    def index():
        # checked on every load: the files it names change with each version
        return FileResponse(WEB / "index.html", headers={"Cache-Control": "no-cache"})

    @app.get("/next")
    @app.get("/next/")
    def next_page(request: Request):  # where the page was before 1.0.0
        return RedirectResponse("./" if request.url.path.endswith("/next") else "../")  # relative: ingress adds a path prefix

    app.mount("/", WebFiles(directory=WEB), name="web")
