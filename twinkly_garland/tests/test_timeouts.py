"""Time limits of the calls to a garland and the ping loop without an answer (app/device.py, app/live.py).
A local server plays a silent garland, no device. Run: python tests/test_timeouts.py"""
import logging
import socket
import threading
import time

import requests

from harness import *  # noqa
from app import device, layered, live

device.CONNECT_S, device.READ_S = 0.3, 0.3
bad = []


def check(cond, what):
    if not cond:
        bad.append(what)


class Records(logging.Handler):
    def __init__(self):
        super().__init__()
        self.lines = []

    def emit(self, record):
        self.lines.append(record.getMessage())


records = Records()
logging.getLogger("twinkly.device").addHandler(records)


def server(reply):
    """reply(request bytes) -> bytes to answer with, or None to stay silent."""
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(16)
    held = []

    def serve():
        while True:
            c, _ = srv.accept()
            held.append(c)
            data = c.recv(4096)
            out = reply(data) if data else None
            if out is not None:
                c.sendall(out)
                c.close()

    threading.Thread(target=serve, daemon=True).start()
    return srv.getsockname()[1]


def session():
    s = requests.Session()
    s.mount("http://", device.TimeoutAdapter())
    return s


def timed(fn):
    t0 = time.monotonic()
    try:
        fn()
    except Exception as exc:
        return exc, time.monotonic() - t0
    return None, time.monotonic() - t0


# a garland that takes the request and never answers
port = server(lambda data: None)
exc, took = timed(lambda: session().get(f"http://127.0.0.1:{port}/x"))
check(isinstance(exc, requests.ReadTimeout) and took < 2, f"read limit: {exc!r} after {took:.1f} s")

# the client of xled, through connect(): the login gets no answer
asked = []
port = server(lambda data: asked.append(data.split(b"\r\n")[0]))
device._clients.clear()
real_open = device.open_socket
device.open_socket = lambda host, p=80, timeout=0.3: real_open(host, port if p == 80 else p, timeout)
ci = device.connect("127.0.0.1")
ci._base_url = f"http://127.0.0.1:{port}/xled/v1/"
exc, took = timed(ci.get_mode)
check(isinstance(exc, requests.ReadTimeout) and took < 3, f"login limit: {exc!r} after {took:.1f} s")
check(asked == [b"POST /xled/v1/login HTTP/1.1"], f"the login was not reached: {asked}")
device.open_socket = real_open

# a connection nobody answers: the port of each try is in the log, once a minute
real_dial, calls = device._dial, []


def lost_first(address, timeout):
    calls.append(address)
    if len(calls) % 2:
        err = socket.timeout("timed out")
        err.local_port = 40001
        raise err
    return real_dial(address, timeout)


port = server(lambda data: None)
device._dial = lost_first
exc, _ = timed(lambda: device.open_socket("127.0.0.1", port))
check(isinstance(exc, socket.timeout), f"the first failure is raised: {exc!r}")
check(len(records.lines) == 1 and "from port 40001" in records.lines[0] and "answered in" in records.lines[0],
      f"diagnostic line: {records.lines}")
timed(lambda: device.open_socket("127.0.0.1", port))
check(len(records.lines) == 1 and len(calls) == 3, f"a second try within a minute: {len(calls)} calls")
device._dial = real_dial

# a real refusal keeps the port it was tried from, and requests sees its usual error
free = socket.socket()
free.bind(("127.0.0.1", 0))
closed = free.getsockname()[1]
free.close()
exc, _ = timed(lambda: real_dial(("127.0.0.1", closed), 0.3))
check(isinstance(exc, OSError) and exc.local_port > 0, f"local port of a failure: {exc!r}")
device._diagnosed.clear()
records.lines.clear()
exc, took = timed(lambda: session().get(f"http://127.0.0.1:{closed}/x"))
check(isinstance(exc, requests.ConnectionError) and took < 3, f"closed port: {exc!r}")
check(len(records.lines) == 1 and "no connection from port" in records.lines[0], f"a request logs its port: {records.lines}")


# the ping loop: gives up after GIVE_UP_S, not after a number of errors, and lets others take the lock in between
class Silent:
    def get_mode(self):
        time.sleep(0.2)
        raise requests.ConnectTimeout("silent")


dev = {"name": "Balcony", "host": "fake-host"}
for hold in (False, True):
    st = live.LiveStream(dev, None, "test", hold=hold)
    st.ci, st.GIVE_UP_S, st.PING_S = Silent(), 1.0, 0.1
    t0 = time.monotonic()
    st.ping_thread.start()
    waits = []
    for _ in range(3):
        time.sleep(0.15)
        w0 = time.monotonic()
        with device.lock_for(dev["host"]):
            waits.append(time.monotonic() - w0)
    check(max(waits) < 0.5, f"the lock is starved: {waits}")
    st.ping_thread.join(timeout=1.5)
    if hold:
        check(st.ping_thread.is_alive() and not st.stop_evt.is_set(), "a try-on stream gave up")
        st.stop_evt.set()
        st.ping_thread.join(timeout=2)
    else:
        check(st.stop_evt.is_set() and "does not answer" in (st.ended or ""), f"did not give up: {st.ended}")

print("\n".join(bad) if bad else "OK")
raise SystemExit(1 if bad else 0)
