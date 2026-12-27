"""Diagnostics of a slow start of a live effect: which step it waited for, and where every thread stood meanwhile.
Only writes to the log; a start in the usual time writes nothing."""
import logging
import sys
import threading
import time
import traceback
from contextlib import contextmanager

log = logging.getLogger("twinkly.timing")
SLOW_S = 5.0   # a start (or a ping of a stream) that takes this long is logged
DUMP_S = 20.0  # a start that is still running after this long: the stacks of all threads are logged
_current = threading.local()


class _Watch:
    def __init__(self, what: str):
        self.what, self.t0 = what, time.monotonic()
        self.steps: list = []  # (name, seconds) of the finished steps
        self.now: list = []    # the steps running now, the outer one first


@contextmanager
def watch(what: str):
    """Time one start. Inside another watch of the same thread it is part of that one."""
    if getattr(_current, "watch", None) is not None:
        yield
        return
    w = _current.watch = _Watch(what)
    timer = threading.Timer(DUMP_S, _dump, (w,))
    timer.daemon = True
    timer.start()
    try:
        yield
    finally:
        timer.cancel()
        _current.watch = None
        took = time.monotonic() - w.t0
        if took >= SLOW_S:
            steps = ", ".join(f"{n} {s:.1f} s" for n, s in w.steps if s >= 0.1)
            log.warning("slow start: %s took %.1f s (%s)", what, took, steps or "no step took 0.1 s")


@contextmanager
def step(name: str):
    """A part of the watched start; without a watch nothing happens."""
    w = getattr(_current, "watch", None)
    if w is None:
        yield
        return
    t0 = time.monotonic()
    w.now.append(name)
    try:
        yield
    finally:
        w.now.pop()
        w.steps.append((name, time.monotonic() - t0))


@contextmanager
def locked(lock, name: str):
    """`with lock`, the wait for it being a step."""
    with step(name):
        lock.acquire()
    try:
        yield
    finally:
        lock.release()


def _dump(w: _Watch) -> None:
    names = {t.ident: t.name for t in threading.enumerate()}
    out = [f"start still running after {DUMP_S:.0f} s: {w.what}, in step {' > '.join(w.now) or '-'}; all threads:"]
    for ident, frame in sys._current_frames().items():
        out.append(f"--- thread {names.get(ident, ident)}")
        out += [line.rstrip() for line in traceback.format_stack(frame)]
    log.warning("\n".join(out))
