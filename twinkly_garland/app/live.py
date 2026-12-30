"""Streaming a live effect to a garland, and what an effect knows about a sensor (InputTracker)."""
import io
import logging
import math
import threading
import time

import numpy as np

from . import device, formula, timing

log = logging.getLogger("twinkly.live")

MAX_SLEW = 900.0  # max change of a colour channel per second (0..255): a full swing takes ~0.3 s, so no strobing even if a formula asks for it


class InputTracker:
    """Everything an effect can know about one sensor: the smoothed 0..1 value (with an auto range if wanted),
    its running phase, and event signals (kick, age, count, direction, speed of change)."""
    EVENT_TAU = 1.2   # a kick fades in about this many seconds
    BASE_TAU = 5.0    # the slow baseline a jump is measured against
    WARM = 4.0        # no events while the auto range settles after the start
    WINDOW_S = 1800.0

    def __init__(self, inp: dict, now: float):
        self.inp, self.t_start = inp, now
        self.auto = bool(inp.get("auto"))
        self.thr = float(inp.get("kick", 0.12))
        self.win = []          # (time, raw) once a second
        self.last_sample = -1e9
        self.lo = self.hi = None
        self.raw = None
        self.value = float(inp["default"])
        self.base = None
        self.seen = False      # a real value has arrived (it may come a moment after the start)
        self.kick, self.age, self.count, self.dir, self.delta, self.phase = 0.0, 120.0, 0, 0, 0.0, 0.0
        self.prev_v = None
        self.last_evt = -1e9
        self.manual = None     # a value 0..1 set by hand (the sliders of the editor) instead of the sensor

    def fire(self, now: float, direction: int = 1):
        """An event on demand (the kick button of the editor)."""
        self.kick, self.dir, self.age, self.last_evt = 0.9, direction, 0.0, now
        self.count += 1

    def seed(self, values: list, now: float):
        """History from Home Assistant: the auto range is useful from the first frame."""
        if not values:
            return
        step = self.WINDOW_S / len(values)
        self.win = [(now - self.WINDOW_S + (i + 1) * step, v) for i, v in enumerate(values)]
        self._range()

    def _range(self):
        vals = [v for _, v in self.win]
        self.lo, self.hi = (min(vals), max(vals)) if vals else (None, None)

    def _norm(self, raw: float) -> float:
        inp = self.inp
        if self.auto and self.lo is not None:
            span = max(float(inp.get("span") or 0.0), abs(inp["max"] - inp["min"]) * 0.05, 1e-9)
            lo, hi = self.lo, self.hi
            if hi - lo < span:
                mid = (hi + lo) / 2
                lo, hi = mid - span / 2, mid + span / 2
            return min(1.0, max(0.0, (raw - lo) / (hi - lo)))
        return min(1.0, max(0.0, (raw - inp["min"]) / (inp["max"] - inp["min"])))

    def update(self, raw, dt: float, now: float):
        inp = self.inp
        target = None
        if self.manual is not None:
            target = self.manual
            self.raw = inp["min"] + target * (inp["max"] - inp["min"])
            a = 1.0 if inp["smooth"] <= 0.01 else 1 - math.exp(-dt / inp["smooth"])
            self.value += (target - self.value) * a
        elif raw is None:  # no entity or it is not available: the default value of the sensor
            self.raw = None
            a = 1.0 if inp["smooth"] <= 0.01 else 1 - math.exp(-dt / inp["smooth"])
            self.value += (float(inp["default"]) - self.value) * a
        else:
            self.raw = raw
            if not self.seen:  # the first value is where the sensor stands, not a jump from the default
                self.seen, self.base = True, None
            if self.auto and now - self.last_sample >= 1.0:
                self.last_sample = now
                self.win.append((now, raw))
                while self.win and now - self.win[0][0] > self.WINDOW_S:
                    self.win.pop(0)
                self._range()
            target = self._norm(raw)
            a = 1.0 if inp["smooth"] <= 0.01 else 1 - math.exp(-dt / inp["smooth"])
            self.value += (target - self.value) * a
        v = self.value
        if self.base is None:
            self.base = target if target is not None else v
        # events are measured on the raw target, not on the smoothed value (which is still catching up after a jump)
        jump = (target - self.base) if target is not None else 0.0
        if now - self.t_start > self.WARM and abs(jump) > self.thr and now - self.last_evt > 0.8:
            self.kick = min(1.0, 0.45 + abs(jump) * 1.2)
            self.dir = 1 if jump > 0 else -1
            self.count += 1
            self.age = 0.0
            self.last_evt = now
            self.base = target
        else:
            if target is not None:
                self.base += (target - self.base) * (1 - math.exp(-dt / self.BASE_TAU))
            self.kick *= math.exp(-dt / self.EVENT_TAU)
            self.age = min(120.0, self.age + dt)
        if self.prev_v is not None:
            self.delta += ((v - self.prev_v) / dt - self.delta) * (1 - math.exp(-dt / 0.5))
        self.prev_v = v
        self.phase += v * dt


class _Relogins(logging.Handler):
    """Counts the 401 answers xled logs when another client took the device's single login token."""
    def __init__(self):
        super().__init__()
        self.count = 0

    def emit(self, record):
        if "401" in record.getMessage():
            self.count += 1


_relogins = _Relogins()
logging.getLogger("xled.auth").addHandler(_relogins)


class Crossfade:
    """The picture before flows into the new scene. The bytes of a frame are linear light (see compose.even), so their
    weighted mean keeps the brightness: no dip in the middle. The old side is the old scene, still moving, or, without
    one, the last frame it gave."""

    def __init__(self, seconds: float, frame: bytes, scene=None):
        self.seconds, self.old, self.scene = seconds, frame, scene
        self.start = None
        self.done = False

    def mix(self, new: bytes, now: float) -> bytes:
        if self.start is None:
            self.start = now
        x = (now - self.start) / self.seconds
        if self.scene is not None and x < 1:
            try:
                self.old = self.scene.frame()
            except Exception as exc:  # it must never stop the new one: its last frame stands in
                log.warning("the old effect failed during the change: %s", exc)
                self.scene = None
        if x >= 1 or len(self.old) != len(new):
            self.done, self.scene = True, None
            return new
        w = x * x * (3 - 2 * x)  # starts and ends gently
        a = np.frombuffer(self.old, dtype=np.uint8).astype(np.float64)
        b = np.frombuffer(new, dtype=np.uint8).astype(np.float64)
        return (a + (b - a) * w + 0.5).astype(np.uint8).tobytes()


class LiveStream:
    """Streams the frames of a scene (layered.LayeredScene, particles.ParticleScene) to a garland in real-time mode (UDP), and puts the garland back
    the way it was when the stream ends. If somebody else changes the mode of the device (Home Assistant
    turns the light off, the phone app), the stream ends without fighting back.

    Two threads: the frame loop only sends UDP packets (never waits for HTTP), the ping loop asks the device for
    its mode every 0.25 s. The device keeps ONE login token: when another client logs in (the Home Assistant Twinkly
    integration polls about every 30 s) our token dies, the device ignores our frames, and the ping notices it
    (HTTP 401), logs in again and the picture continues. A quick ping keeps that freeze short."""

    PING_S = 0.25
    GIVE_UP_S = 30.0  # without an answer; counted in time, as a failed call takes from milliseconds to READ_S

    def __init__(self, dev: dict, scene, name: str, fps: float = 8.0, in_round: bool = False, hold: bool = False):
        self.dev, self.scene, self.name = dev, scene, name
        self.in_round = in_round   # started by `random` (other garlands that ask soon after join its round)
        self.hold = hold           # try-on: takes real-time mode back and does not give up, only stop() ends it
        self.set_fps(fps)
        self.stop_evt = threading.Event()
        self.thread = threading.Thread(target=self._run, name=f"frames {dev['name']}", daemon=True)
        self.ping_thread = threading.Thread(target=self._ping_loop, name=f"ping {dev['name']}", daemon=True)
        self.restore = True
        self.ended = None          # why the stream ended, if it did
        self.frames = 0
        self.last_frame: bytes | None = None  # the bytes of the last packet given to the device, for the page
        self.fade: Crossfade | None = None    # while the stream before this one is still seen
        self.fps_actual = 0.0
        self.compute_ms = 0.0
        self.ping_ms = 0.0
        self.ping_max_ms = 0.0     # slowest ping of the last ~minute (a re-login shows up here)
        self._ping_peaks = []
        self.relogins0 = 0
        self.prev_mode = None
        self.ci = None
        self.started = None

    def set_fps(self, fps: float):
        self.fps = max(2.0, min(25.0, float(fps)))
        self.interval = 1.0 / self.fps

    # -- control ------------------------------------------------------------------------------------------
    def start(self):
        """Replaces the stream that is running on the device, if any: the device is already streaming then, so the scene
        changes without leaving real-time mode in between, and the mode from before the first stream is what is restored.
        The old picture flows into the new one (the setting "crossfade")."""
        host, name = self.dev["host"], self.dev["name"]
        with timing.locked(device.control_lock(host), f"{name}: control lock"):
            with timing.locked(device.lock_for(host), f"{name}: device lock"):
                if host in device.scanning_hosts:
                    raise RuntimeError("a position scan is running")
                with timing.step(f"{name}: connect"):
                    self.ci = device.connect(host)  # before the old stream stops: an unreachable garland changes nothing
            old, inherit = device.live_hosts.get(host), None
            if old is not None:
                running = old.thread.is_alive()
                inherit = old.prev_mode if running else None
                with timing.step(f"{name}: stop the old stream"):
                    old.stop(restore=False)
                if running:
                    self.fade = self._fade_from(old)
            with timing.locked(device.lock_for(host), f"{name}: device lock after the stop"):
                if inherit is not None:
                    self.prev_mode = inherit
                else:
                    with timing.step(f"{name}: switch to real-time mode"):
                        self.prev_mode = device.retry(self.ci.get_mode).get("mode")
                        device.retry(self.ci.set_mode, "rt")
                device.live_hosts[host] = self
            self.relogins0 = _relogins.count
            self.started = time.time()
            self.thread.start()
            self.ping_thread.start()

    @staticmethod
    def _fade_from(old) -> "Crossfade | None":
        seconds = device.crossfade_seconds()
        if seconds <= 0:
            return None
        if old.last_frame is None:  # replaced before its first frame: its own change has not begun
            return old.fade
        # never more than two scenes: a change during a change starts from the picture as it is, standing still
        scene = old.scene if old.fade is None and not old.thread.is_alive() else None
        return Crossfade(seconds, old.last_frame, scene)

    def stop(self, restore: bool = True):
        self.restore = self.restore and restore
        self.stop_evt.set()
        me = threading.current_thread()
        for th in (self.thread, self.ping_thread):
            if th.is_alive() and th is not me:
                th.join(timeout=15)

    def status(self) -> dict:
        return {"device": self.dev["name"], "scene": self.name, "fps": round(self.fps_actual, 1), "frames": self.frames,
                "compute_ms": round(self.compute_ms, 1), "ping_ms": round(self.ping_ms), "ping_max_ms": round(self.ping_max_ms),
                "relogins": _relogins.count - self.relogins0, "seconds": round(time.time() - (self.started or time.time())),
                "ended": self.ended, "round": self.in_round, "values": self.scene.values()}

    # -- the frame loop: UDP only -----------------------------------------------------------------------------------
    def _run(self):
        host, errors, t_fps, n_fps = self.dev["host"], 0, time.time(), 0
        due = time.monotonic()  # when the next frame should go out
        try:
            while not self.stop_evt.is_set():
                t0 = time.time()
                try:
                    frame = self.scene.frame()
                except formula.FormulaError as exc:
                    self.ended = f"the effect failed: {exc}"
                    break
                if self.fade is not None:
                    frame = self.fade.mix(frame, time.monotonic())
                    if self.fade.done:
                        self.fade = None
                self.compute_ms = self.compute_ms * 0.9 + (time.time() - t0) * 1000 * 0.1
                try:
                    self.ci.set_rt_frame_socket(io.BytesIO(frame), 3)  # no HTTP lock: the token is only read
                    self.last_frame = frame
                    errors = 0
                except Exception as exc:  # e.g. the token is being renewed right now
                    errors += 1
                    if errors > 60 and not self.hold:
                        self.ended = f"frames cannot be sent ({type(exc).__name__})"
                        self.restore = False
                        break
                self.frames += 1
                n_fps += 1
                if time.time() - t_fps >= 2.0:
                    self.fps_actual, t_fps, n_fps = n_fps / (time.time() - t_fps), time.time(), 0
                # by a schedule, not by sleeping a fixed time: late wake-ups do not add up; after a long stall start anew
                due = max(due + self.interval, time.monotonic())
                self.stop_evt.wait(due - time.monotonic())
        finally:
            self.stop_evt.set()
            if self.ping_thread.is_alive() and self.ping_thread is not threading.current_thread():
                self.ping_thread.join(timeout=5)
            if device.live_hosts.get(host) is self:
                device.live_hosts.pop(host, None)
            if self.restore:
                self._restore()
            log.info("live stream %s on %s ended (%s)", self.name, self.dev["name"], self.ended or "stopped")

    # -- the ping loop: keeps the token alive, notices a mode change by someone else ----------------------------------------
    def _ping_loop(self):
        host, failing_since = self.dev["host"], None
        while not self.stop_evt.is_set():
            t0, waited, failed = time.time(), None, False
            try:
                with device.lock_for(host):
                    waited = time.time() - t0
                    mode = self.ci.get_mode().get("mode")
                    if mode != "rt" and self.hold and not self.stop_evt.is_set():
                        log.info("%s: the mode was changed to %r by someone else: real-time mode again", self.dev["name"], mode)
                        self.ci.set_mode("rt")
                        mode = "rt"
                failing_since = None
                self.ping_ms = (time.time() - t0) * 1000
                self._ping_peaks = [(t, v) for t, v in self._ping_peaks if t0 - t < 60] + [(t0, self.ping_ms)]
                self.ping_max_ms = max(v for _, v in self._ping_peaks)
                if mode != "rt":
                    self.ended = f"the mode was changed to {mode!r} by someone else"
                    self.restore = False
                    self.stop_evt.set()
                    break
            except Exception as exc:
                failed = True
                if failing_since is None:
                    failing_since = time.monotonic() - (time.time() - t0 - (waited or 0.0))  # when this call began
                if not self.hold and time.monotonic() - failing_since >= self.GIVE_UP_S:
                    self.ended = f"the device does not answer ({type(exc).__name__})"
                    self.restore = False
                    self.stop_evt.set()
                    break
            finally:
                self._log_slow_ping(time.time() - t0, waited)
            # after a failure always a pause: taken again at once, the device lock starves whoever waits for it
            self.stop_evt.wait(self.PING_S if failed else max(0.0, self.PING_S - (time.time() - t0)))

    def _log_slow_ping(self, took: float, waited: float | None):
        """The status shows the pings of the running stream only: a slow one of a stream being replaced is seen here."""
        if took >= timing.SLOW_S:
            log.warning("%s: slow ping of %s: %.1f s, %.1f s of it waiting for the device lock%s", self.dev["name"], self.name, took,
                        took if waited is None else waited, ", the stream is being replaced" if self.stop_evt.is_set() else "")

    def _restore(self):
        try:
            with device.lock_for(self.dev["host"]):
                try:
                    device.retry(self.ci.set_mode, self.prev_mode or "off")
                except Exception:  # e.g. movie mode on a device with no movie
                    device.retry(self.ci.set_mode, "off")
        except Exception as exc:
            log.warning("restore after the live stream failed: %s", exc)


def stop_for(dev: dict, restore: bool = True) -> bool:
    """Stop the live stream of a device, if any. Waits for a start that is in progress, and then stops that one."""
    with device.control_lock(dev["host"]):
        st = device.live_hosts.get(dev["host"])
        if st is None:
            return False
        st.stop(restore)
        return True
