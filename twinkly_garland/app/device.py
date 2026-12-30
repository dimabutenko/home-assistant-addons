"""Device access: login, layout cache, per-device settings and the layouts effects are computed on."""
import functools
import json
import logging
import math
import os
import socket
import threading
import time
from pathlib import Path

import numpy as np
import requests
import urllib3
from xled import ControlInterface
from xled.udp_client import UDPClient

log = logging.getLogger("twinkly.device")
DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
_locks: dict = {}
_control_locks: dict = {}
scanning_hosts: set = set()  # devices in real-time mode for a position scan: leave them alone
live_hosts: dict = {}  # host -> LiveStream: a live scene is streaming to this device


def lock_for(host: str) -> threading.RLock:
    """One re-entrant lock per device. The device keeps a single login token, so two
    requests logging in at the same time invalidate each other (HTTP 401, 'verify failed'):
    every sequence of calls to a device must run under this lock."""
    return _locks.setdefault(host, threading.RLock())


def control_lock(host: str) -> threading.RLock:
    """One re-entrant lock per device for who streams to it: every start and stop of a live stream (and whatever decides from
    "nothing is streaming") runs under it, so two requests cannot both start one. Take it BEFORE lock_for(host), never while
    holding that one: stopping a stream waits for threads that need lock_for."""
    return _control_locks.setdefault(host, threading.RLock())


def retry(fn, *args, tries=4):
    """The device HTTP server sometimes drops the connection mid-request."""
    last = None
    for i in range(tries):
        try:
            return fn(*args)
        except Exception as exc:
            last = exc
            time.sleep(0.5 * (i + 1))
    _clients.clear()  # start from a fresh login next time (a stream that still holds the old client keeps its own socket)
    raise last


_clients: dict = {}


class SendOnlyUDP(UDPClient):
    """xled binds its UDP socket to the local port 7777 (the port it sends to), so a second garland in the same process,
    or a client that has not been garbage collected yet, fails with "Address in use". Sending needs no fixed local port."""

    @property
    def handle(self):
        if self._handle is None:
            self._handle = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
        return self._handle


# ---- time limits of the HTTP calls ----------------------------------------
# xled sets none: a connection the garland leaves unanswered held the device lock for about 133 s (ticket #297).

CONNECT_S, READ_S = 3.0, 10.0
DIAG_EVERY_S = 60.0  # an unplugged garland must not fill the log
_diagnosed: dict = {}  # host -> time of the last second try


def _dial(address: tuple, timeout: float) -> socket.socket:
    """A connected TCP socket. A failure carries the local port it was tried from in `local_port`."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        sock.settimeout(timeout)
        sock.connect(address)
        return sock
    except OSError as exc:
        exc.local_port = sock.getsockname()[1]
        sock.close()
        raise


def open_socket(host: str, port: int = 80, timeout: float = CONNECT_S) -> socket.socket:
    """_dial, and for a failure a second try on a new port, only to tell in the log whether the garland loses single
    connections or is gone. The first failure is raised either way."""
    try:
        return _dial((host, port), timeout)
    except OSError as exc:
        now = time.monotonic()
        if now - _diagnosed.get(host, -DIAG_EVERY_S) >= DIAG_EVERY_S:
            _diagnosed[host] = now
            try:
                with _dial((host, port), timeout) as again:
                    second = f"answered in {time.monotonic() - now:.2f} s from port {again.getsockname()[1]}"
            except OSError as exc2:
                second = f"failed too from port {exc2.local_port} ({type(exc2).__name__})"
            log.warning("%s: no connection from port %s (%s); a second try %s", host, exc.local_port, type(exc).__name__, second)
        raise


class _Connection(urllib3.connection.HTTPConnection):
    def _new_conn(self) -> socket.socket:
        try:
            sock = open_socket(self.host, self.port, self.timeout)
        except socket.timeout as exc:
            raise urllib3.exceptions.ConnectTimeoutError(self, f"Connection to {self.host} timed out") from exc
        except OSError as exc:
            raise urllib3.exceptions.NewConnectionError(self, f"Failed to establish a new connection: {exc}") from exc
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)  # as urllib3 does
        return sock


class _Pool(urllib3.HTTPConnectionPool):
    ConnectionCls = _Connection


class TimeoutAdapter(requests.adapters.HTTPAdapter):
    """Mounted on the session of a client, so it covers every request of xled, the login too."""

    def init_poolmanager(self, *args, **kwargs):
        super().init_poolmanager(*args, **kwargs)
        self.poolmanager.pool_classes_by_scheme = {**self.poolmanager.pool_classes_by_scheme, "http": _Pool}

    def send(self, request, **kwargs):
        if kwargs.get("timeout") is None:
            kwargs["timeout"] = (CONNECT_S, READ_S)
        return super().send(request, **kwargs)


def connect(host: str) -> ControlInterface:
    """Shared client per device (keeps its login token). Call it while holding lock_for(host)."""
    open_socket(host).close()  # fails fast, before a login is tried
    if host not in _clients:
        ci = ControlInterface(host)
        ci.session.mount("http://", TimeoutAdapter())
        ci._udpclient = SendOnlyUDP(7777, host)  # xled's REALTIME_UDP_PORT_NUMBER
        _clients[host] = ci
    return _clients[host]


# ---- layout cache -------------------------------------------------------

def _layout_path(name: str) -> Path:
    return DATA_DIR / "layouts" / f"{name}.json"


def get_layout(dev: dict, refresh: bool = False) -> list:
    """Returns [{x,y,z}, ...]; reads from the device and caches it."""
    path = _layout_path(dev["name"])
    if refresh or not path.exists():
        with lock_for(dev["host"]):
            ci = connect(dev["host"])
            lay = retry(lambda: ci.session.get(ci.base_url + "led/layout/full").json())
        coords = [{"x": c["x"], "y": c["y"], "z": c.get("z", 0)} for c in lay["coordinates"]]
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(coords))
        return coords
    return json.loads(path.read_text())


# ---- per-device settings and the "physical" layout used for rendering -----------

def _settings_path() -> Path:
    return DATA_DIR / "settings.json"


def load_settings() -> dict:
    try:
        return json.loads(_settings_path().read_text())
    except (OSError, ValueError):
        return {}


CROSSFADE_DEFAULT = 3.0  # seconds one live effect flows into the next one
CROSSFADE_MAX = 10.0


def crossfade_seconds() -> float:
    """One setting for all garlands; 0 = effects change at once."""
    try:
        v = float(load_settings().get("crossfade", CROSSFADE_DEFAULT))
    except (TypeError, ValueError):
        return CROSSFADE_DEFAULT
    return max(0.0, min(CROSSFADE_MAX, v))


def save_crossfade(seconds: float) -> None:
    st = load_settings()
    st["crossfade"] = seconds
    _settings_path().write_text(json.dumps(st, indent=1))


def device_settings(name: str) -> dict:
    return load_settings().get("devices", {}).get(name, {})


def device_aspect(name: str):
    return device_settings(name).get("aspect")


def device_shape(name: str) -> str:
    """'wall' (a flat area: a window, a wall) or 'tree' (a cone seen from one side)."""
    return "tree" if device_settings(name).get("shape") == "tree" else "wall"


def device_shade(name: str) -> float:
    """How much the far side of a tree is dimmed (0 = not at all, 1 = the back is dark); a wall has none."""
    if device_shape(name) != "tree":
        return 0.0
    return max(0.0, min(1.0, float(device_settings(name).get("shade", 0.5))))


LIVE_FPS_DEFAULT = 12.0


def device_live_fps(name: str) -> float:
    """Frames a second of a live scene on this garland (2..25)."""
    try:
        v = float(device_settings(name).get("live_fps", LIVE_FPS_DEFAULT))
    except (TypeError, ValueError):
        v = LIVE_FPS_DEFAULT
    return max(2.0, min(25.0, v))


def save_device_settings(name: str, **changes) -> None:
    """Keys: live_fps (frames a second of a live scene), aspect (float or None), shape ('wall' / 'tree'), shade (0..1, dimming of the far side of a tree), back (indexes of the LEDs on the far side of a tree, from a scan)."""
    st = load_settings()
    dev = st.setdefault("devices", {}).setdefault(name, {})
    for k, v in changes.items():
        if v is None or (k == "shape" and v == "wall") or (k == "back" and not v):
            dev.pop(k, None)
        else:
            dev[k] = float(v) if k in ("aspect", "shade", "live_fps") else v
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    _settings_path().write_text(json.dumps(st, indent=1))


def physical(layout: list, aspect=None) -> list:
    """Layout in 'height units': y in [0, 1], x centred with the real width/height ratio.
    Twinkly stretches a scan to x -1..1, y 0..1, which squeezes circles into ovals on a wall
    that is not 2:1; `aspect` (real width / height) puts the proportions back."""
    xs = [p["x"] for p in layout]
    ys = [p["y"] for p in layout]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    w, h = (x1 - x0) or 1.0, (y1 - y0) or 1.0
    a = aspect or (w / h)
    xc = (x0 + x1) / 2
    return [{"x": (p["x"] - xc) / w * a, "y": (p["y"] - y0) / h, "z": p.get("z", 0)} for p in layout]


MAPPINGS = ("plane", "apex", "cone", "wrap")


class Layout(list):
    """A layout (a list of {x, y, z}) that also knows the frame it is measured in. The effects and the formulas take the centre of the lit
    area for the middle of the picture (r, a, u, v): that is the centre of the bounding box of the LEDs unless `box` = (x0, x1, y0, y1) says
    otherwise. The disk the tip mapping lays a tree on has its centre (the tip) at (0, 0.5) whatever the LEDs fill of it."""
    box = None
    shade = None   # one brightness factor (0..1) per LED, applied to every picture drawn on this layout (the far side of a tree is dimmer)
    back = None    # of a tree: the LEDs on its far side, what `mapped` needs; None = not a tree, mappings change nothing


def tree_polar(layout: list, back=()) -> tuple:
    """For every LED of a tree: (s, theta) - s = its distance from the tip along the cone, 0 at the tip and 1 at the base (that is the
    height below the tip), theta = its angle around the trunk in radians, 0 at the front (the side the camera saw), -pi..pi, the back at +-pi.

    With a 3D layout (a tree scanned from two sides) the angle comes from x and z across the tree at that height; with a 2D layout (one side)
    from where the LED stands across the tree (the width of the tree at that height is taken from the LEDs around it): a LED seen from the
    front is on the near half, one in `back` (not seen by the scan, so on the far side) on the far half."""
    return _tree_polar(tuple((p["x"], p["y"], p.get("z", 0)) for p in layout), frozenset(back))


@functools.lru_cache(maxsize=16)  # every thumbnail and every start asks for the same tree again
def _tree_polar(points: tuple, back: frozenset) -> tuple:
    n = len(points)
    x, y, z = (np.array(c, dtype=np.float64) for c in zip(*points))
    xs, ys = x.tolist(), y.tolist()
    y_top, y_bot = max(ys), min(ys)
    height = (y_top - y_bot) or 1.0
    has_z = max((abs(p[2]) for p in points), default=0) > 1e-6
    top = sorted(points, key=lambda p: -p[1])[:max(3, n // 20)]
    xc = sorted(p[0] for p in top)[len(top) // 2]
    zc = sorted(p[2] for p in top)[len(top) // 2] if has_z else 0.0

    near = np.abs(y[None, :] - y[:, None]) <= 0.05 * height  # (LED, LEDs at about its height)
    at = (0.9 * (near.sum(axis=1) - 1)).astype(int)

    def spread(vals):
        """For every LED the 90th percentile of vals over the LEDs near its height."""
        return np.sort(np.where(near, vals[None, :], np.inf), axis=1)[np.arange(n), at].tolist()

    wide = spread(np.abs(x - xc))
    deep_all = spread(np.abs(z - zc)) if has_z else None
    least = 0.05 * (max(xs) - min(xs))
    out = []
    for i, (px, py, pz) in enumerate(points):
        half = max(wide[i], 1e-6, least)
        cx = max(-1.0, min(1.0, (px - xc) / half))
        if has_z:
            cz = max(-1.0, min(1.0, (pz - zc) / max(deep_all[i], 1e-6)))
            theta = math.atan2(cx, cz)
        else:
            theta = math.pi - math.asin(cx) if i in back else math.asin(cx)
        theta = (theta + math.pi) % (2 * math.pi) - math.pi
        out.append(((y_top - py) / height, theta))
    return tuple(out)


def _tree_width(layout: list) -> float:
    """Width of the tree at its base divided by its height (the layout is in height units)."""
    xs = [p["x"] for p in layout]
    return (max(xs) - min(xs)) or 0.5


def tree_shade(layout: list, back=(), strength: float = 0.5) -> list:
    """A brightness factor for every LED of a tree: 1 at the front, 1 - strength at the back, smooth round the sides. It gives the picture
    a body (the LEDs on the far side shine through the tree, but dimmer)."""
    return [1.0 - strength * (0.5 - 0.5 * math.cos(th)) for _s, th in tree_polar(layout, back)]


def apex_layout(layout: list, back=()) -> list:
    """A tree laid out like a round window whose centre is the tip: an effect that spreads from the centre of the window then spreads
    from the top of the tree down to its base, and an effect that turns around the centre turns around the trunk. The distance from the
    centre is the distance from the tip along the cone (0 at the tip, the radius 0.5 of the disk at the base), the angle is the angle
    around the trunk (all of it, 360 degrees)."""
    if len(layout) < 3:
        return layout
    out = [{"x": 0.5 * s * math.sin(th), "y": 0.5 + 0.5 * s * math.cos(th), "z": 0} for s, th in tree_polar(layout, back)]
    disk = Layout(out)
    disk.box = (-0.5, 0.5, 0.0, 1.0)  # the tip is the centre of the picture, the base circle its edge
    return disk


def cone_layout(layout: list, back=()) -> list:
    """The cone surface (without the base) rolled out flat: a sector of a circle with the tip at the top. Distances along the surface are
    kept, so an effect keeps its true shapes (a circle stays a circle, a diagonal stripe becomes a spiral round the tree). The sector is
    narrower than the full circle: 2*pi*R/L, about 109 degrees for a tree 180 cm high and 115 cm wide at the base. The seam is at the back."""
    if len(layout) < 3:
        return layout
    radius = _tree_width(layout) / 2           # of the base, in heights
    slant = math.hypot(1.0, radius)            # the length of the side of the cone
    k = radius / slant                         # the sector angle is 2*pi*k
    out = []
    for s, th in tree_polar(layout, back):
        d, psi = s * slant, th * k
        out.append({"x": d * math.sin(psi), "y": 1.0 - d * math.cos(psi), "z": 0})
    return Layout(out)


def wrap_layout(layout: list, back=()) -> list:
    """The surface of the tree as a strip: x = the way round the trunk (one turn is the length of the circle at the middle of the tree), y = the
    height. An effect that repeats along x (stripes, waves) closes round the tree without a seam; the seam is at the back."""
    if len(layout) < 3:
        return layout
    turn = math.pi * _tree_width(layout) / 2   # the circle at half the height: 2*pi*(R/2) with R = width/2
    out = [{"x": (th / (2 * math.pi)) * turn, "y": 1.0 - s, "z": 0} for s, th in tree_polar(layout, back)]
    strip = Layout(out)
    strip.box = (-turn / 2, turn / 2, 0.0, 1.0)
    return strip


def render_layout(dev: dict, mapping: str = "plane") -> list:
    """The layout effects are computed on. `mapping` (apex, cone, wrap) only applies to a garland whose shape is 'tree'."""
    lay = physical(get_layout(dev), device_aspect(dev["name"]))
    if device_shape(dev["name"]) != "tree" or len(lay) < 3:
        return lay
    out = Layout(lay)
    out.back = device_settings(dev["name"]).get("back", [])
    strength = device_shade(dev["name"])
    if strength > 0:
        out.shade = tree_shade(lay, out.back, strength)
    return mapped(out, mapping)


def mapped(layout: list, mapping: str) -> list:
    """The physical layout of a tree laid out another way (MAPPINGS); any other layout, and "plane", as it is.
    The far side stays dimmer: the shade belongs to the LEDs, not to the picture."""
    back = getattr(layout, "back", None)
    if back is None or mapping not in MAPPINGS or mapping == "plane":
        return layout
    out = {"apex": apex_layout, "cone": cone_layout, "wrap": wrap_layout}[mapping](layout, back)
    out.shade, out.back = layout.shade, back
    return out

