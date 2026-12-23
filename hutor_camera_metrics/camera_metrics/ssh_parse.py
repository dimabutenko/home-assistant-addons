"""Parsers for the output of the whitelisted camera-shell commands (pure functions, no network, no paramiko).

The formats were captured from the real camera (tests/fixtures/). Every parser takes the cleaned body of one command
(see clean()) and returns plain data or raises ParseError when the output is not what it expects.
"""
import re

from . import diag

NOISE = re.compile(r"^sh \(\d+\): drop_caches: 3$")
_DMESG = re.compile(r"^\[\s*(\d+\.\d+)\]\s?(.*)$")
_ESC = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
_KB = re.compile(r"^(\w[\w()]*):\s+(\d+) kB$")


class ParseError(Exception):
    pass


def clean(raw, cmd):
    """Raw terminal text of one command -> list of lines without the echoed command, the prompt, CR and escapes."""
    text = _ESC.sub("", raw.replace("\r\n", "\n").replace("\r", "\n"))
    lines = text.split("\n")
    while lines and not lines[-1].strip():
        lines.pop()
    if lines and lines[-1].strip() == "#":
        lines.pop()
    if lines and lines[0].strip() == cmd:
        lines.pop(0)
    return lines


def parse_dmesg(lines):
    """-> (entries [(stamp_text, stamp, text)] without the drop_caches noise, noise stamps [float], last_stamp or None).

    The newest line of the kernel buffer is almost always the noise line (one per ~1.2 s), so last_stamp is the kernel
    uptime within a couple of seconds of the poll; it anchors the time conversion.
    """
    out, noise, last = [], [], None
    for l in lines:
        m = _DMESG.match(l)
        if not m:
            continue
        st, text = m.group(1), m.group(2)
        last = float(st)
        if NOISE.match(text.strip()):
            noise.append(last)
        else:
            out.append((st, last, text))
    return out, noise, last


def parse_date(lines, now=None):
    """getDateInfo -> UTC epoch. The camera prints its wall clock (UTC since 2026-12-24, see diag.TZ_HOURS) labelled 'UTC'.

    now: the real clock; before diag.LEGACY_UNTIL a result more than diag.FUTURE_S ahead of it is an old-zone (UTC+3) clock."""
    for l in lines:
        m = diag._DATE.match(l.strip())
        if m:
            e = diag._wall_epoch(int(m.group(6)), diag.MONTHS.get(m.group(1), 0) or 1, int(m.group(2)),
                                 int(m.group(3)), int(m.group(4)), int(m.group(5)), diag.TZ_HOURS)
            if e is not None:
                if now is not None and now < diag.LEGACY_UNTIL and e > now + diag.FUTURE_S:
                    e -= diag.LEGACY_HOURS * 3600
                return e
    raise ParseError("no date line")


_CAP = re.compile(r"capturemode is:(\d+)\s+(\d+)\*(\d+)@(\d+)fps")
_LINKS = re.compile(r"preview link\s+((?:ch\d+:\d+\s*)+)")
_ROW = re.compile(r"^chan(\d+)\s+(\S+)\s+(\w+)\s+(\w+) stream\s+(\S+)\s+(\d+)\s+\d{4}-\d\d-\d\d \d\d:\d\d:\d\d")


def parse_preview(lines):
    """getPreviewStatus -> {"fps", "width", "height", "links": {ch: n}, "playback": n, "recording": 0/1,
    "clients": {stream: n}, "overlapped": {stream: sum}}."""
    text = "\n".join(lines)
    d = {"links": {}, "clients": {}, "overlapped": {}, "playback": 0, "recording": 0}
    m = _CAP.search(text)
    if not m:
        raise ParseError("no capturemode line")
    d["width"], d["height"], d["fps"] = int(m.group(2)), int(m.group(3)), int(m.group(4))
    m = _LINKS.search(text)
    if m:
        d["links"] = {k[2:]: int(v) for k, v in re.findall(r"(ch\d+):(\d+)", m.group(1))}
    m = re.search(r"^\s+playback link:(\d+)", text, re.M)       # not "max playback link:2"
    if m:
        d["playback"] = int(m.group(1))
    d["recording"] = 0 if re.search(r"record status:\s*not record", text) else 1 if "record status:" in text else 0
    for l in lines:
        r = _ROW.match(l.strip())
        if r:
            s = r.group(4)
            d["clients"][s] = d["clients"].get(s, 0) + 1
            d["overlapped"][s] = d["overlapped"].get(s, 0) + int(r.group(6))
    return d


_IF_HEAD = re.compile(r"^(\S+)\s+Link encap")
_RXTX = re.compile(r"^(RX|TX) packets:(\d+) errors:(\d+) dropped:(\d+) overruns:(\d+)")
_BYTES = re.compile(r"RX bytes:(\d+) .*TX bytes:(\d+)")


def parse_ifconfig(lines):
    """-> {iface: {rx_packets, rx_errors, rx_dropped, rx_overruns, tx_..., rx_bytes, tx_bytes}}."""
    ifs, cur = {}, None
    for l in lines:
        m = _IF_HEAD.match(l)
        if m:
            cur = ifs.setdefault(m.group(1), {})
            continue
        if cur is None:
            continue
        m = _RXTX.match(l.strip())
        if m:
            p = m.group(1).lower()
            cur[p + "_packets"], cur[p + "_errors"] = int(m.group(2)), int(m.group(3))
            cur[p + "_dropped"], cur[p + "_overruns"] = int(m.group(4)), int(m.group(5))
            continue
        m = _BYTES.search(l)
        if m:
            cur["rx_bytes"], cur["tx_bytes"] = int(m.group(1)), int(m.group(2))
    ifs = {k: v for k, v in ifs.items() if "rx_packets" in v and "rx_bytes" in v}
    if not ifs:
        raise ParseError("no interface blocks")
    return ifs


_CPU = re.compile(r"^CPU:\s+(.*)$")
_LOAD = re.compile(r"^Load average:\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)")


def parse_top(lines):
    """`top -b -n 1` -> {"cpu": {usr, sys, nic, idle, io, irq, sirq: percent}, "load": (1m, 5m, 15m)}."""
    cpu, load = None, None
    for l in lines:
        m = _CPU.match(l)
        if m:
            cpu = {k: float(v) for v, k in re.findall(r"([\d.]+)% (\w+)", m.group(1))}
            continue
        m = _LOAD.match(l)
        if m:
            load = tuple(float(x) for x in m.groups())
    if not cpu or load is None:
        raise ParseError("no CPU/load line")
    return {"cpu": cpu, "load": load}


MEM_FIELDS = ("MemTotal", "MemFree", "MemAvailable", "Cached", "Shmem", "Slab", "AnonPages", "Unevictable",
              "CmaTotal", "CmaFree")


def parse_meminfo(lines):
    """`diagnose 2` (/proc/meminfo) -> {field: kB} for MEM_FIELDS."""
    d = {}
    for l in lines:
        m = _KB.match(l.strip())
        if m and m.group(1) in MEM_FIELDS:
            d[m.group(1)] = int(m.group(2))
    if "MemTotal" not in d or "MemAvailable" not in d:
        raise ParseError("no MemTotal/MemAvailable")
    return d


_IRQ = re.compile(r"^\s*\d+:\s+((?:\d+\s+)+)\S+\s+\d+\s+\S+\s+(\S+)\s*$")
IRQ_NAMES = {"DWC_ETH_QOS": "eth", "mmc0": "mmc"}


def parse_interrupts(lines):
    """`diagnose 1` (/proc/interrupts) -> {name: total over CPUs} for the interrupts of IRQ_NAMES plus the NAND."""
    d = {}
    for l in lines:
        m = _IRQ.match(l)
        if not m:
            continue
        dev = m.group(2)
        name = IRQ_NAMES.get(dev) or ("nand" if dev.endswith(".nand") else None)
        if name:
            d[name] = sum(int(x) for x in m.group(1).split())
    if "eth" not in d:
        raise ParseError("no ethernet interrupt line")
    return d
