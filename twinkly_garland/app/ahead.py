"""Thumbnails computed ahead of the page (task 29): after the start and after a change of an effect, a palette or a
layout, the missing clips are made one at a time, with pauses, so that the first opening is quick too.

A thread of its own, and slow on purpose: after every frame of a clip it sleeps in proportion to the time the frame took,
longer while a live scene streams, so the streams keep their pace."""
import logging
import os
import threading
import time

from . import device, hadata, layered

log = logging.getLogger("twinkly.ahead")

SETTLE_S = 3.0      # after a change: several changes in a row make one pass
RETRY_S = 300.0     # after a pass that could not make everything (a garland or Home Assistant did not answer)
IDLE_PAUSE = 1.0    # sleep after a frame, times what the frame took: half of one core
BUSY_PAUSE = 4.0    # the same while a live scene streams: a fifth
SLEEP_MIN_S = 0.02  # shorter pauses are added up: a system may not sleep that briefly
MAX_WANTED = layered.CLIP_DISK_MAX - 100  # more would push each other out of the disk; the rest is left to the page

_wake = threading.Event()
_stop = threading.Event()
_thread: threading.Thread | None = None
_owed = 0.0  # seconds of pause not slept yet


class _Interrupted(Exception):
    """Stopped, or something changed: the list of what is wanted is no longer right."""


def poke() -> None:
    """Something that a thumbnail shows may have changed."""
    _wake.set()


def start(devices) -> None:
    """`devices` returns the configured garlands."""
    global _thread
    _stop.clear()
    poke()
    _thread = threading.Thread(target=_run, args=(devices,), name="clips-ahead", daemon=True)
    _thread.start()


def stop() -> None:
    _stop.set()
    _wake.set()
    if _thread is not None:
        _thread.join(timeout=10)


def _pause(took: float) -> None:
    global _owed
    busy = any(st.thread.is_alive() for st in list(device.live_hosts.values()))
    _owed += took * (BUSY_PAUSE if busy else IDLE_PAUSE)
    if _owed >= SLEEP_MIN_S:
        _stop.wait(_owed)
        _owed = 0.0
    if _stop.is_set() or _wake.is_set():
        raise _Interrupted


def _wanted(devices: list) -> tuple:
    """({key: (effect, layout)} in the order the page shows them, whether every garland could be asked)."""
    items = layered.load()
    items = sorted(items, key=lambda i: i.get("origin") == layered.ADDON) + layered.templates()
    out, complete = {}, True
    for dev in devices:
        try:
            layout = device.render_layout(dev)
        except Exception as exc:
            log.info("thumbnails for %s wait: its layout cannot be read (%s)", dev["name"], exc)
            complete = False
            continue
        base = layered.layout_key(layout)
        for item in items:
            if len(out) >= MAX_WANTED:
                return out, complete
            out.setdefault(layered.clip_key(item, base), (item, layout))
    return out, complete


def one_pass(devices: list) -> bool:
    """Makes what is missing. False: something could not be made and is worth another try."""
    wanted, complete = _wanted(devices)
    missing = []
    for key, what in wanted.items():
        try:
            os.utime(layered.clips_dir() / key)  # still wanted: the old keys go first when the disk is full
        except OSError:
            missing.append((key, what))
    made, t0 = 0, time.time()
    for key, (item, layout) in missing:
        if (layered.clips_dir() / key).exists():  # the page was faster
            continue
        try:
            if layered.clip_ahead(item, layout, key, _pause):
                made += 1
            else:
                complete = complete and not hadata.available()  # without Home Assistant another try changes nothing
        except _Interrupted:
            raise
        except Exception as exc:  # one broken effect does not stop the others
            log.warning("no thumbnail of %s: %s", item.get("name"), exc)
    if made:
        log.info("%d thumbnails computed ahead in %.0f s", made, time.time() - t0)
    return complete


def _run(devices) -> None:
    retry = None
    while not _stop.is_set():
        _wake.wait(retry)
        if _stop.wait(SETTLE_S):
            break
        _wake.clear()
        try:
            retry = None if one_pass(devices()) else RETRY_S
        except _Interrupted:
            retry = None
        except Exception:
            log.exception("the thumbnails could not be computed ahead")
            retry = RETRY_S
