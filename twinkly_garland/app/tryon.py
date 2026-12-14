"""Try-on: the effect of the editor plays on chosen garlands and nothing from outside switches them meanwhile.

One try-on at a time, kept in memory only (a restart of the add-on ends it). A held garland has its own LiveStream with its
own LayeredScene on its own layout. What comes from outside (Home Assistant, the play API) is remembered per garland and
carried out when the try-on ends; without it the garland returns to what it did before. Without a heartbeat for LEASE_S the
try-on ends by itself.

Locks: `_guard` (the try-on) is taken before device.control_lock (a garland), never while holding one.
"""
import logging
import threading
import time
import uuid
from contextlib import contextmanager
from dataclasses import dataclass, field

from . import device, layered, live

log = logging.getLogger("twinkly.tryon")

NAME = "try-on"   # what a held garland says it plays
LEASE_S = 120.0
CHECK_S = 1.0


class Scene:
    """A LayeredScene that the frame loop and the editor's requests can use at the same time."""

    def __init__(self, scene):
        self.scene, self.lock = scene, threading.Lock()

    def _locked(self, fn, *args):
        with self.lock:
            return fn(*args)

    def frame(self):
        return self._locked(self.scene.frame)

    def values(self):
        return self._locked(self.scene.values)

    def apply(self, item: dict):
        self._locked(self.scene.apply, item)

    def inputs(self) -> set:
        return self._locked(lambda: set(self.scene.trk))

    def set_manual(self, name: str, value):
        self._locked(lambda: name in self.scene.trk and self.scene.set_manual(name, value))

    def fire(self, name: str):
        self._locked(lambda: name in self.scene.trk and self.scene.fire(name))


@dataclass
class Hold:
    dev: dict
    stream: live.LiveStream
    # what the garland played before: the name of a live effect (None = no live effect, its mode is stream.prev_mode)
    before: str | None = None
    fps: float | None = None      # of that effect, None = the setting of the garland
    in_round: bool = False
    started: float | None = None
    # what came from outside meanwhile: None, "off", "on", "stop", "next" or "effect" (with `effect` and `effect_fps`)
    play: str | None = None
    effect: str | None = None
    effect_fps: float | None = None
    brightness: int | None = None  # percent


@dataclass
class Session:
    id: str
    holds: dict = field(default_factory=dict)  # host -> Hold
    beat: float = field(default_factory=time.monotonic)
    done: threading.Event = field(default_factory=threading.Event)


class Expired(LookupError):
    """There is no try-on with this id (ended by the page, another one, the lease or a restart)."""


_guard = threading.RLock()
_session: Session | None = None
_holds: dict = {}  # host -> Hold, of the current session
player = None      # set by main.py: start_live, start_random, changed()


def holds(host: str) -> bool:
    return host in _holds


def command(host: str, play: str | None = None, effect: str | None = None, fps: float | None = None,
            brightness: int | None = None) -> bool:
    """A command from outside for a garland. False: it is not held, carry it out. True: it is kept for the end."""
    with device.control_lock(host):
        h = _holds.get(host)
        if h is None:
            return False
        if brightness is not None:
            h.brightness = brightness
        if play == "effect":
            h.play, h.effect, h.effect_fps = "effect", effect, fps
        elif play == "off":
            h.play = "off"
        elif play == "on":  # "turn on" switches nothing that is on already
            if h.play in (None, "off", "stop"):
                h.play = "on"
        elif play == "stop":  # ends a live effect, does not turn a garland on
            if h.play != "off":
                h.play = "stop"
        elif play == "next":  # only something for a garland that plays a live effect
            if h.play == "effect" or (h.play in (None, "on") and h.before):
                h.play = "next"
        log.info("%s: in try-on, a command from outside is kept for later (%s)", h.dev["name"], play or "brightness")
        return True


@contextmanager
def _locked(hosts):
    """The control locks of several garlands, always in the same order."""
    locks = [device.control_lock(h) for h in sorted(hosts)]
    for lock in locks:
        lock.acquire()
    try:
        yield
    finally:
        for lock in reversed(locks):
            lock.release()


def start(devs: list, item: dict) -> dict:
    """Hold the garlands `devs` and play `item` on them. A try-on that runs is taken over: a garland in both keeps what it
    did before and what came from outside, one that is left out is released."""
    global _session
    layered.clean(item)  # a bad effect changes nothing
    with _guard:
        old = _session
        if old is not None:
            old.done.set()
        s = Session(uuid.uuid4().hex[:12], old.holds if old is not None else {})
        wanted = {d["host"] for d in devs}
        _release([h for h in s.holds if h not in wanted], s)
        out = []
        for dev in devs:
            out.append(_take(dev, item, s))
        s.beat = time.monotonic()
        _session = s if s.holds else None
        if s.holds:
            threading.Thread(target=_watch, args=(s,), daemon=True).start()
    _changed()
    return {"id": s.id if s.holds else None, "devices": out}


def _take(dev: dict, item: dict, s: Session) -> dict:
    name, host = dev["name"], dev["host"]
    held = s.holds.get(host)
    try:
        with device.control_lock(host):
            if held is not None and held.stream.thread.is_alive():
                held.stream.scene.apply(item)
                return {"device": name, "tryon": True}
            if host in device.scanning_hosts:
                return {"device": name, "error": "a position scan is running"}
            running = device.live_hosts.get(host)
            was_playing = running is not None and running.thread.is_alive()  # asked before start() stops it
            fps = device.device_live_fps(name)
            scene = Scene(layered.LayeredScene(item, device.render_layout(dev)))
            stream = live.LiveStream(dev, scene, NAME, fps, hold=True)
            stream.start()
            if held is not None:  # its stream had failed: what was before the try-on stays
                held.stream = stream
                return {"device": name, "tryon": True}
            h = Hold(dev, stream)
            if was_playing:
                h.before, h.in_round, h.started = running.name, running.in_round, running.started
                h.fps = None if running.fps == fps else running.fps
            s.holds[host] = _holds[host] = h
            return {"device": name, "tryon": True}
    except Exception as exc:
        log.warning("%s: try-on did not start: %s", name, exc)
        if held is not None:
            _release([host], s)
        return {"device": name, "error": f"cannot try the effect on: {exc}"}


def _current(sid: str) -> Session:
    s = _session
    if s is None or s.id != sid:
        raise Expired("the try-on has ended")
    s.beat = time.monotonic()
    return s


def heartbeat(sid: str) -> dict:
    s = _current(sid)  # without _guard: a slow start or update must not delay it
    return {"devices": [h.dev["name"] for h in list(s.holds.values())]}


def update(sid: str, item: dict) -> None:
    layered.clean(item)
    with _guard:
        for h in _current(sid).holds.values():
            h.stream.scene.apply(item)


def manual(sid: str, name: str, value, kick: bool) -> None:
    """A sensor value set by hand (None = back to the sensor) or the test jump."""
    with _guard:
        s = _current(sid)
        if not any(name in h.stream.scene.inputs() for h in s.holds.values()):
            raise KeyError(name)
        for h in s.holds.values():
            if kick:
                h.stream.scene.fire(name)
            else:
                h.stream.scene.set_manual(name, value)


def stop(sid: str | None = None) -> bool:
    """End the try-on `sid` (None = whichever runs)."""
    global _session
    with _guard:
        s = _session
        if s is None or (sid is not None and s.id != sid):
            return False
        _session = None
        s.done.set()
        _release(list(s.holds), s)
    _changed()
    return True


def _watch(s: Session):
    while not s.done.wait(CHECK_S):
        if time.monotonic() - s.beat <= LEASE_S:
            continue
        with _guard:
            if _session is s and time.monotonic() - s.beat > LEASE_S:
                log.info("no heartbeat for %.0f s: the try-on ends", LEASE_S)
                stop(s.id)


def _changed():
    if player is not None:
        player.changed()


# ---- the end: per garland, the last command from outside, or what it did before -----------------------------------

def _release(hosts: list, s: Session) -> None:
    if not hosts:
        return
    with _locked(hosts):  # no command from outside may slip in between "released" and "carried out"
        released = [s.holds.pop(host) for host in hosts]
        for host in hosts:
            _holds.pop(host, None)
        rounds, following = [], []  # garlands that go into a `random` round together
        for h in released:
            try:
                _brightness(h)
                if h.play == "off":
                    _off(h)
                elif h.play == "stop":
                    h.stream.stop()
                elif h.play == "next":
                    following.append(h)
                elif h.play == "effect" and h.effect == "random":
                    rounds.append(h)
                elif h.play == "effect":
                    _play(h, h.effect, h.effect_fps)
                elif h.play == "on" and not h.before and (h.stream.prev_mode or "off") == "off":
                    rounds.append(h)
                else:
                    _restore(h)
            except Exception as exc:
                log.warning("%s: after the try-on: %s", h.dev["name"], getattr(exc, "detail", exc))
                h.stream.stop()
        _round(rounds, False)
        _round(following, True)


def _brightness(h: Hold):
    if h.brightness is None:
        return
    try:
        with device.lock_for(h.dev["host"]):
            device.retry(device.connect(h.dev["host"]).set_brightness, h.brightness)
    except Exception as exc:
        log.warning("%s: the brightness was not set: %s", h.dev["name"], exc)


def _off(h: Hold):
    h.stream.stop(restore=False)
    with device.lock_for(h.dev["host"]):
        device.retry(device.connect(h.dev["host"]).set_mode, "off")


def _play(h: Hold, effect: str, fps: float | None):
    out = player.start_live(effect, [h.dev["name"]], fps)
    if not any("live" in o for o in out):
        log.warning("%s: after the try-on %r did not start: %s", h.dev["name"], effect, out)
        _restore(h)


def _round(group: list, following: bool):
    if not group:
        return
    shown = {h.before for h in group if h.before}
    try:
        out = player.start_random([h.dev["name"] for h in group], None, following, skip=shown)
    except Exception as exc:
        out = []
        log.warning("random after the try-on did not start: %s", getattr(exc, "detail", exc))
    started = {o["device"] for o in out if "live" in o}
    for h in group:
        if h.dev["name"] not in started:
            _restore(h)


def _restore(h: Hold):
    """What the garland did before the try-on: the same live effect, or its mode."""
    if h.before:
        try:
            out = player.start_live(h.before, [h.dev["name"]], h.fps, True, h.in_round)
            if any("live" in o for o in out):
                st = device.live_hosts.get(h.dev["host"])
                if st is not None:
                    st.started = h.started  # not a new round: others must not join it because of the try-on
                return
        except Exception as exc:  # e.g. it was renamed or deleted in the editor
            log.warning("%s: %r cannot be restored: %s", h.dev["name"], h.before, getattr(exc, "detail", exc))
    h.stream.stop()
