"""Reading Home Assistant entities (for live effects).

In the add-on the Supervisor proxy is used (`homeassistant_api: true`, token from SUPERVISOR_TOKEN, base
http://supervisor/core). For development TWINKLY_HA_BASE / TWINKLY_HA_TOKEN can point at a Home Assistant directly.
Live scenes get their values from the websocket API (`subscribe_entities`: Home Assistant pushes every change): one
background thread keeps the connection, so reading a value never blocks a frame. History, the entity search and the
thumbnails use the REST API.
"""
import json
import logging
import math
import os
import re
import threading
import time
import urllib.parse
from datetime import datetime, timedelta, timezone

import requests
from websockets.sync.client import connect as ws_connect

log = logging.getLogger("twinkly.ha")
KEEP_S = 120.0      # unsubscribe from an entity nobody asked for during this long
TICK_S = 0.2        # how soon the connection thread notices a newly wanted entity
PRIME_S = 2.0       # how long a scene that starts waits for its first values
CACHE_S = 30.0      # the list of all states and the histories are reused for this long
ENTITY_RE = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")

_http = requests.Session()  # one kept connection instead of a new one for every request


class HAError(RuntimeError):
    pass


def base_url() -> str:
    return (os.environ.get("TWINKLY_HA_BASE") or "http://supervisor/core").rstrip("/")


def token() -> str:
    return os.environ.get("TWINKLY_HA_TOKEN") or os.environ.get("SUPERVISOR_TOKEN") or ""


def available() -> bool:
    return bool(token())


def _get(path: str, timeout: float = 6):
    if not available():
        raise HAError("Home Assistant access is not available (needs the add-on permission homeassistant_api)")
    try:
        r = _http.get(base_url() + "/api" + path, headers={"Authorization": f"Bearer {token()}"}, timeout=timeout)
    except requests.RequestException as exc:
        raise HAError(f"cannot reach Home Assistant: {type(exc).__name__}") from None
    if r.status_code == 404:
        raise HAError("entity not found")
    if r.status_code != 200:
        raise HAError(f"Home Assistant answered HTTP {r.status_code}")
    return r.json()


# ---- value of a binding -------------------------------------------------------------------------------

def raw_value(state: dict, attribute: str, on_states: list):
    """Number from a state object, or None when unavailable. Numbers are read as they are; other states
    count as 1 when listed in on_states and 0 otherwise."""
    if state is None:
        return None
    val = state.get("attributes", {}).get(attribute) if attribute else state.get("state")
    if val is None or str(val).lower() in ("unavailable", "unknown", "none", ""):
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return 1.0 if str(val).lower() in on_states else 0.0


def normalize(raw: float, lo: float, hi: float) -> float:
    return min(1.0, max(0.0, (raw - lo) / (hi - lo)))


# ---- the websocket subscription ---------------------------------------------------------------------------

def websocket_url() -> str:
    if not os.environ.get("TWINKLY_HA_BASE"):
        return "ws://supervisor/core/websocket"
    return "ws" + base_url()[4:] + "/api/websocket"


class Watcher:
    def __init__(self, connect=None):
        self.cond = threading.Condition()
        self.connect = connect or (lambda: ws_connect(websocket_url(), open_timeout=6, close_timeout=2, max_size=8_000_000))
        self.wanted: dict = {}   # entity -> last time somebody asked
        self.states: dict = {}   # entity -> {"state":..., "attributes":...}; kept while the connection is down
        self.missing: set = set()  # Home Assistant answered: there is no such entity
        self.problem = None      # why there is no connection
        self.thread = None

    def _want(self, entities) -> None:
        """Call with self.cond held."""
        now = time.time()
        for e in entities:
            self.wanted[e] = now
        if self.thread is None or not self.thread.is_alive():
            self.thread = threading.Thread(target=self._run, daemon=True)
            self.thread.start()
        self.cond.notify_all()

    def get(self, entity: str):
        """Latest known state object, or None. Never waits."""
        if not available():
            return None
        with self.cond:
            self._want((entity,))
            return self.states.get(entity)

    def prime(self, entities, timeout: float = PRIME_S) -> None:
        """Subscribe and wait a moment for the first values (when a scene starts, never from the frame loop)."""
        entities = [e for e in entities if e]
        if not entities or not available():
            return
        with self.cond:
            self._want(entities)
            self.cond.wait_for(lambda: self.problem or all(e in self.states or e in self.missing for e in entities), timeout)

    def error(self, entity: str):
        if not available():
            return "Home Assistant access is not available (needs the add-on permission homeassistant_api)"
        with self.cond:
            return "entity not found" if entity in self.missing else self.problem

    # -- the connection thread --------------------------------------------------------------------------------
    def _run(self):
        delay = 1.0
        while True:
            with self.cond:
                self.cond.wait_for(lambda: self.wanted)
            try:
                with self.connect() as ws:
                    self._auth(ws)
                    delay = 1.0
                    with self.cond:
                        self.problem = None
                    self._session(ws)
            except Exception as exc:
                if not self.problem:
                    log.warning("no connection to Home Assistant: %s", type(exc).__name__)
                with self.cond:
                    self.problem = f"cannot reach Home Assistant: {type(exc).__name__}"
                    self._prune()
                    self.cond.notify_all()
                time.sleep(delay)
                delay = min(30.0, delay * 2)

    def _auth(self, ws):
        json.loads(ws.recv(timeout=6))  # auth_required
        ws.send(json.dumps({"type": "auth", "access_token": token()}))
        if json.loads(ws.recv(timeout=6)).get("type") != "auth_ok":
            raise HAError("Home Assistant refused the token")

    def _prune(self):
        """Call with self.cond held: forget the entities nobody asks for."""
        now = time.time()
        for e in [e for e, t in self.wanted.items() if now - t > KEEP_S]:
            self.wanted.pop(e, None)
            self.states.pop(e, None)
            self.missing.discard(e)

    def _session(self, ws):
        """One connection: the subscription follows the wanted entities. Returns when none is wanted any more."""
        number, sub, first, subscribed = 0, None, False, set()
        while True:
            with self.cond:
                self._prune()
                want = set(self.wanted)
                bad = {e for e in want if not ENTITY_RE.match(e)}  # one bad id would fail the whole subscription
                self.missing |= bad
            want -= bad
            if want != subscribed:
                old, sub = sub, None
                if want:
                    number += 1
                    sub, first = number, True
                    ws.send(json.dumps({"id": sub, "type": "subscribe_entities", "entity_ids": sorted(want)}))
                if old is not None:
                    number += 1
                    ws.send(json.dumps({"id": number, "type": "unsubscribe_events", "subscription": old}))
                subscribed = want
            if not want:
                return
            try:
                msg = json.loads(ws.recv(timeout=TICK_S))
            except TimeoutError:
                continue
            if msg.get("id") != sub:
                continue
            if msg.get("type") == "result" and not msg.get("success"):
                raise HAError("Home Assistant refused the subscription")
            if msg.get("type") == "event":
                self._apply(msg.get("event") or {}, subscribed if first else None)
                first = False

    def _apply(self, event: dict, first_of=None):
        """A message of subscribe_entities: "a" added (whole states), "c" changed, "r" removed. `first_of` = the entities
        of the subscription when this is its first message: the ones it does not name do not exist."""
        added = event.get("a") or {}
        with self.cond:
            if first_of is not None:
                self.missing |= set(first_of) - set(added)
            for e, st in added.items():
                self.states[e] = {"state": st.get("s"), "attributes": st.get("a") or {}}
                self.missing.discard(e)
            for e, change in (event.get("c") or {}).items():
                old = self.states.get(e)
                if old is None:
                    continue
                plus, attributes = change.get("+") or {}, dict(old["attributes"])
                attributes.update(plus.get("a") or {})
                for k in (change.get("-") or {}).get("a") or ():
                    attributes.pop(k, None)
                self.states[e] = {"state": plus.get("s", old["state"]), "attributes": attributes}  # replaced, never changed in place
            for e in event.get("r") or ():
                self.states.pop(e, None)
                self.missing.add(e)
            self.cond.notify_all()


WATCHER = Watcher()


def read_input(inp: dict):
    """(raw, normalized) for an input binding; (None, None) when the value is not available."""
    if not inp.get("entity"):  # no entity
        return None, None
    return _read(inp, WATCHER.get(inp["entity"]))


def _read(inp: dict, state):
    raw = raw_value(state, inp.get("attribute", ""), inp.get("on_states", []))
    if raw is None:
        return None, None
    return raw, normalize(raw, inp["min"], inp["max"])


# ---- all states at once ------------------------------------------------------------------------------------

_all: dict = {"t": 0.0, "items": [], "by_id": {}, "error": None}
_all_lock = threading.Lock()


def all_states() -> list:
    """Every state of Home Assistant, at most CACHE_S old. A failure is kept as long, so callers do not hammer it."""
    with _all_lock:
        if time.time() - _all["t"] > CACHE_S:
            try:
                items = _get("/states")
                _all.update(items=items, by_id={s["entity_id"]: s for s in items}, error=None)
            except HAError as exc:
                _all.update(items=[], by_id={}, error=str(exc))
            _all["t"] = time.time()
        if _all["error"]:
            raise HAError(_all["error"])
        return _all["items"]


def snapshot_source():
    """Values as they are now, without subscribing: for the thumbnails. The states are asked for once, when first needed."""
    box: dict = {}

    def read(inp: dict):
        if not inp.get("entity"):
            return None, None
        if "by_id" not in box:
            try:
                all_states()
                box["by_id"] = _all["by_id"]
            except HAError:
                box["by_id"] = {}
                read.failed = True  # a picture made now must not be kept
        return _read(inp, box["by_id"].get(inp["entity"]))
    return read


# ---- history --------------------------------------------------------------------------------------------------

_hist: dict = {}  # (entity, minutes) -> (time, values)


def prefetch_history(entities, minutes: float = 30.0) -> None:
    """The histories of several entities in one request, for the `history` calls that follow."""
    now = time.time()
    for key in [k for k, v in list(_hist.items()) if now - v[0] > CACHE_S]:
        _hist.pop(key, None)
    todo = sorted({e for e in entities if ENTITY_RE.match(e) and (e, minutes) not in _hist})
    if not todo:
        return
    start = (datetime.now(timezone.utc) - timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%S+00:00")
    data = _get(f"/history/period/{urllib.parse.quote(start)}?filter_entity_id={','.join(todo)}&minimal_response&no_attributes")
    found = {series[0].get("entity_id"): series for series in data or [] if series}
    for e in todo:
        out = []
        for st in found.get(e, []):
            try:
                out.append(float(st["state"]))
            except (KeyError, TypeError, ValueError):
                pass
        _hist[(e, minutes)] = (now, out)


def history(entity: str, minutes: float = 30.0) -> list:
    """Numeric states of the entity over the last minutes (oldest first), for seeding an auto range."""
    hit = _hist.get((entity, minutes))
    if hit is None or time.time() - hit[0] > CACHE_S:
        _hist.pop((entity, minutes), None)
        prefetch_history([entity], minutes)
        hit = _hist.get((entity, minutes))
    return list(hit[1]) if hit else []


def history_points(entity: str, minutes: float = 30.0, on_states=()) -> list:
    """(epoch seconds, number) of the entity over the last minutes (oldest first). Non-numeric states count as 1 when
    listed in on_states and as 0 otherwise; unavailable / unknown are skipped."""
    start = datetime.now(timezone.utc) - timedelta(minutes=minutes)
    q = urllib.parse.quote(start.strftime("%Y-%m-%dT%H:%M:%S+00:00"))
    data = _get(f"/history/period/{q}?filter_entity_id={entity}&minimal_response&no_attributes")
    out = []
    for st in (data[0] if data else []):
        text = str(st.get("state", "")).lower()
        if text in ("unavailable", "unknown", "none", ""):
            continue
        try:
            val = float(text)
        except ValueError:
            val = 1.0 if text in on_states else 0.0
        try:
            t = datetime.fromisoformat(st.get("last_changed") or st.get("last_updated")).timestamp()
        except (TypeError, ValueError):
            t = start.timestamp()
        out.append((max(t, start.timestamp()), val))
    return out


def resample(points: list, t0: float, t1: float, n: int) -> list:
    """Values at n evenly spaced moments between t0 and t1: a state holds until the next change (before the first
    known state the first value is used)."""
    if not points or n < 1:
        return []
    out, k, cur = [], 0, points[0][1]
    for i in range(n):
        t = t0 + (t1 - t0) * (i + 1) / n
        while k < len(points) and points[k][0] <= t:
            cur = points[k][1]
            k += 1
        out.append(cur)
    return out


# ---- how the values of all entities moved, for the page "Sensors" -------------------------------------------------

STATS_HOURS = 24
STATS_KEEP_S = 600.0  # reading a day of everything takes seconds and tens of megabytes
STATS_BATCH = 100     # entities in one request
_stats: dict = {"t": 0.0, "by_id": {}}
_stats_lock = threading.Lock()


CHART_POINTS = 96     # of the small chart of a day: a quarter of an hour each
PEAK_PART = 0.25      # a peak: this part of the day's range away from the level just before (the jump of an effect)
PEAK_TAU = 5.0        # that level follows the value with this time constant, seconds (live.InputTracker.BASE_TAU)


def _numbers(states: list, start: float) -> list:
    """(seconds since `start`, value) of the states that are numbers."""
    out = []
    for s in states:
        try:
            x = float(s.get("state"))
        except (TypeError, ValueError):
            continue
        if not math.isfinite(x):
            continue
        try:
            t = datetime.fromisoformat(s.get("last_changed") or s.get("last_updated")).timestamp() - start
        except (TypeError, ValueError):
            t = 0.0
        out.append((max(0.0, t), x))
    return out


def _peaks(points: list, span: float) -> int:
    """How many times the value left the level just before by more than PEAK_PART of `span`."""
    if span <= 0:
        return 0
    n, (t, value), base = 0, points[0], points[0][1]
    for now, x in points[1:]:
        base = value + (base - value) * math.exp(-max(0.0, now - t) / PEAK_TAU)
        if abs(x - base) > PEAK_PART * span:
            n, base = n + 1, x
        t, value = now, x
    return n


def _chart(points: list, length: float) -> list:
    """[lowest, highest] of every one of CHART_POINTS parts of the period: a short peak stays visible."""
    out, k, last = [], 0, points[0][1]
    for i in range(CHART_POINTS):
        end = length * (i + 1) / CHART_POINTS
        lo = hi = last
        while k < len(points) and (points[k][0] <= end or i == CHART_POINTS - 1):
            last = points[k][1]
            lo, hi = min(lo, last), max(hi, last)
            k += 1
        out.append([float(f"{lo:.4g}"), float(f"{hi:.4g}")])
    return out


def summary(states: list, start: float = 0.0) -> dict:
    """Of the states of one entity (oldest first, from `start`): how many times the state changed, the lowest and highest
    number, how many different states there were, the peaks and a small chart of the numbers. Unavailable and unknown
    count as nothing."""
    seen = [str(s.get("state")) for s in states if str(s.get("state", "")).lower() not in ("unavailable", "unknown", "none", "")]
    points = _numbers(states, start)
    lo, hi = (min(x for _, x in points), max(x for _, x in points)) if points else (None, None)
    moved = bool(points) and hi > lo
    return {"changes": sum(a != b for a, b in zip(seen, seen[1:])), "values": len(set(seen)), "lo": lo, "hi": hi,
            "peaks": _peaks(points, hi - lo) if moved else 0, "chart": _chart(points, STATS_HOURS * 3600) if moved else []}


def stats() -> dict:
    """entity_id -> summary of the last STATS_HOURS, at most STATS_KEEP_S old. An entity without history is left out."""
    with _stats_lock:
        if time.time() - _stats["t"] > STATS_KEEP_S:
            ids = sorted(s["entity_id"] for s in all_states())
            start = datetime.now(timezone.utc) - timedelta(hours=STATS_HOURS)
            q = urllib.parse.quote(start.strftime("%Y-%m-%dT%H:%M:%S+00:00"))
            out = {}
            for i in range(0, len(ids), STATS_BATCH):
                batch = ",".join(ids[i:i + STATS_BATCH])
                for series in _get(f"/history/period/{q}?filter_entity_id={batch}&minimal_response&no_attributes", 30) or []:
                    if series:
                        out[series[0].get("entity_id")] = summary(series, start.timestamp())
            _stats.update(t=time.time(), by_id=out)
        return _stats["by_id"]


# ---- areas ----------------------------------------------------------------------------------------------------

# the REST API has no list of areas; a template has them, with the entities that are in an area through their device
AREAS_TEMPLATE = ("{% set ns = namespace(out=[]) %}{% for a in areas() %}"
                  "{% set ns.out = ns.out + [[area_name(a), area_entities(a) | list]] %}{% endfor %}{{ ns.out | to_json }}")
_areas: dict = {"t": 0.0, "by_id": {}}


def areas() -> dict:
    """entity_id -> name of its area, at most CACHE_S old. Empty when Home Assistant does not tell: the list of entities
    works without areas."""
    with _all_lock:
        if time.time() - _areas["t"] > CACHE_S:
            try:
                r = _http.post(base_url() + "/api/template", headers={"Authorization": f"Bearer {token()}"},
                               json={"template": AREAS_TEMPLATE}, timeout=6)
                r.raise_for_status()
                _areas["by_id"] = {e: str(name) for name, entities in json.loads(r.text) for e in entities}
            except (requests.RequestException, ValueError, TypeError) as exc:
                log.warning("no areas from Home Assistant: %s", type(exc).__name__)
                _areas["by_id"] = {}
            _areas["t"] = time.time()
        return _areas["by_id"]


# ---- entity search for the editor -------------------------------------------------------------------------

def search(q: str, limit: int = 30) -> list:
    items = all_states()
    area = areas()
    q = q.strip().lower()
    out = []
    for s in items:
        eid = s["entity_id"]
        name = str(s.get("attributes", {}).get("friendly_name", ""))
        if not q or q in eid.lower() or q in name.lower():
            out.append((0 if eid.lower().startswith(q) else 1, eid, name, s))
    out.sort(key=lambda r: (r[0], r[1]))
    return [{"entity_id": e, "name": n, "state": str(s.get("state"))[:24], "area": area.get(e, ""),
             "unit": s.get("attributes", {}).get("unit_of_measurement", ""),
             "attributes": [a for a, v in s.get("attributes", {}).items() if isinstance(v, (int, float)) and not isinstance(v, bool)][:10]}
            for _, e, n, s in out[:limit or None]]
