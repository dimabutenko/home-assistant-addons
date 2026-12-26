"""Diagnostics collector: parse the camera diagnostic dump (ISAPI System/diagnosedData) and keep the significant lines.

Pure parsing and state live here (no camera access, no network), so everything is testable on a saved sample.
The dump is plain text made of ``***module_X***`` blocks; most of it is static /proc and ps output. Only the log-like
lines matter: kernel lines ``[uptime] ...``, DSP lines ``2026-12-5 11:46:48 ...`` (wall clock of the camera, no zone),
syslog-style ``Dec  5 11:46:59 ...`` and ``[2026-11-01 18:11:57]`` lines from the flash log.

The dump is a snapshot of ring buffers, so consecutive dumps overlap. Dedupe is by (resolved timestamp, text) with
multiplicity (the same text twice in one second is two lines); kernel-uptime lines are keyed by the raw uptime and a boot
counter instead of the resolved time, so a small change of the clock anchor between two dumps cannot resend them.

The camera stamps lines with whole seconds and Loki does not keep the order of equal timestamps (and drops an identical
line at an identical timestamp), so each line is sent with its ordinal inside its second added as nanoseconds. The ordinal
is the position in the dump, so a resent line and a line added to an already sent second both get a stable place.
"""
import binascii
import collections
import datetime as dt
import json
import re
from pathlib import Path

TZ_HOURS = 0              # camera wall clock (no zone in the lines) = UTC (the camera zone was set to UTC on 2026-12-24)
# Transition: before that the camera printed UTC+3 (Minsk) wall clocks. Dumps and ring buffers still hold such stamps, so until
# LEGACY_UNTIL a stamp that would lie in the future (more than FUTURE_S after "now") is read as old-zone time (minus LEGACY_HOURS),
# and a line whose old-zone key was already sent is not sent again at the shifted time. Remove with LEGACY_UNTIL.
LEGACY_HOURS = 3
LEGACY_UNTIL = 1798675200  # 2026-12-31 00:00 UTC
FUTURE_S = 300
MAX_LINE = 600
SEEN_PRUNE_S = 8 * 86400  # Loki rejects samples older than a week, so older keys are never needed again
MONTHS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}

_ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
_CTRL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f\ufffd]")
_BLOCK = re.compile(r"^\*\*\*([A-Za-z0-9_]+)\*\*\*\s*$")
_DATE = re.compile(r"^[A-Z][a-z]{2} ([A-Z][a-z]{2}) +(\d{1,2}) (\d\d):(\d\d):(\d\d) \S+ (\d{4})$")
_UPTIME = re.compile(r"^(\d+\.\d+) \d+\.\d+$")
_KERNEL = re.compile(r"^\[\s*(\d+\.\d+)\]\s?")
_WALL = re.compile(r"^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d\d):(\d\d)\s?")
_SYSLOG = re.compile(r"^([A-Z][a-z]{2})\s+(\d{1,2}) (\d\d):(\d\d):(\d\d) ")
_BRACKET = re.compile(r"^(?:\[logID:\d+\])?\[(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\]")

# (reason, regex). Strong: any line. Weak: only lines that carry a timestamp (the static /proc and ps dumps contain
# words like "ipc_reboot", "AttemptFails", "Zoom" that are not events).
_STRONG = [
    ("fld", re.compile(r"FLD(?![a-z0-9])")),           # [DSP_FLD], "FLD start! fps=", not dtom_fld_stream
    ("lost_frame", re.compile(r"lost frame", re.I)),
    ("frame_interval", re.compile(r"frame interval", re.I)),
    ("frames_cost", re.compile(r"rcv \d+ frames cost", re.I)),
    ("reboot", re.compile(r"soft_wd_reboot|abnormal reboot|normal reboot|\bdev reboot", re.I)),
    ("no_stream", re.compile(r"have no stream", re.I)),
    ("level", re.compile(r"(?<![A-Za-z])(?:ERR|WRN)(?![A-Za-z])|\[(?:E|W|ERR|WRN|ERROR|WARN|WARNING)\]")),
]
_WEAK = [
    ("exception", re.compile(r"exception", re.I)),
    ("reboot", re.compile(r"reboot", re.I)),
    ("ktrap", re.compile(r"ktrap", re.I)),
    ("watchdog", re.compile(r"watchdog|soft_wd", re.I)),
    ("crash", re.compile(r"crash", re.I)),
    ("oom", re.compile(r"(?<![A-Za-z])oom(?![a-z])|out of memory", re.I)),
    ("fatal", re.compile(r"fatal", re.I)),
    ("timeout", re.compile(r"time-?out|timed out", re.I)),
    ("disconnect", re.compile(r"disconnect", re.I)),
    ("ipvbc", re.compile(r"IPVBC")),
    ("bsc_lnk", re.compile(r"bsc lnk", re.I)),
    ("error", re.compile(r"error", re.I)),
    ("warn", re.compile(r"warn", re.I)),
    ("fail", re.compile(r"fail", re.I)),
]
_ENC_BLOCK = re.compile(r"module enc_(\d) fld status start")
_ENC_LOST = re.compile(r"^total lost frame times:\s*(\d+)")
_RETRANS_HDR = re.compile(r"^Tcp:\s+RtoAlgorithm")
_NETSTAT = re.compile(r"^tcp6?\s+\d+\s+(\d+)\s+\S+:554\s+\S+\s+ESTABLISHED")


class DiagError(Exception):
    """The dump cannot be interpreted (no collection time, empty, not a dump)."""


def clean(line):
    s = _CTRL.sub("", _ANSI.sub("", line)).rstrip()
    return s[:MAX_LINE]


def module_of(block):
    b = (block or "").lower()
    if b == "module_dsp":
        return "dsp"
    if b == "module_isp":
        return "isp"
    if b in ("module_bsp",) or b.startswith("bsp_"):
        return "bsp"
    if b == "module_heop":
        return "heop"
    if b.startswith("module_syslog"):
        return "syslog"
    return "other"


def classify(text, timestamped):
    """Return the reason a line is significant, or None."""
    for name, rx in _STRONG:
        if rx.search(text):
            return name
    if timestamped:
        for name, rx in _WEAK:
            if rx.search(text):
                return name
    return None


def shape(text):
    """The line without time and numbers, to group kept lines into patterns."""
    s = _KERNEL.sub("", text, 1)
    s = _WALL.sub("", s, 1)
    s = _SYSLOG.sub("", s, 1)
    s = _BRACKET.sub("", s, 1)
    s = re.sub(r"0x[0-9a-fA-F]+|\d+", "N", s)
    return s.strip()[:90]


def _wall_epoch(y, mo, d, h, mi, s, tz_hours):
    try:
        base = dt.datetime(y, mo, d, h, mi, s, tzinfo=dt.timezone.utc)
    except ValueError:
        return None
    return base.timestamp() - tz_hours * 3600


class Rec:
    __slots__ = ("block", "module", "kind", "raw", "epoch", "text", "reason", "seq")

    def __init__(self, block, module, kind, raw, epoch, text, reason):
        self.block, self.module, self.kind, self.raw, self.epoch, self.text, self.reason = \
            block, module, kind, raw, epoch, text, reason
        self.seq = 0                 # ordinal among the kept lines of the same second, in dump order


class Dump:
    def __init__(self):
        self.collect_epoch = None
        self.anchor_up = None        # kernel uptime seconds at the anchor
        self.anchor_epoch = None     # UTC epoch at the anchor
        self.seen = 0                # lines in the dump
        self.kept = []               # [Rec]
        self.enc_lost = {}           # {"0": 13426, ...}
        self.fld_starts = 0
        self.fld_ends = 0
        self.retrans_segs = None
        self.rtsp_sendq_max = None
        self.rtsp_sessions = 0
        self.blocks = []


def parse(text, tz_hours=None, now=None):
    """Parse a dump text into a Dump. Raises DiagError when the collection time cannot be found.

    now: the real clock (epoch) of the caller; only used before LEGACY_UNTIL to recognise stamps written in the old camera zone."""
    if tz_hours is None:
        tz_hours = TZ_HOURS
    legacy = now is not None and now < LEGACY_UNTIL
    raw_lines = re.split(r"\r\n|\r|\n", text)
    lines = [clean(l) for l in raw_lines]
    d = Dump()
    d.seen = sum(1 for l in lines if l)
    if not any(l.startswith("***module_") for l in lines):
        raise DiagError("not a diagnostic dump (no ***module_ blocks)")

    # -- anchors: header date (module_bsp) and the adjacent uptime/date pair --
    header_epoch = None
    for i, l in enumerate(lines):
        m = _DATE.match(l)
        if m and header_epoch is None:
            header_epoch = _wall_epoch(int(m.group(6)), MONTHS.get(m.group(1), 0) or 1, int(m.group(2)),
                                       int(m.group(3)), int(m.group(4)), int(m.group(5)), tz_hours)
        if l.startswith("=========uptime"):
            mu = _UPTIME.match(lines[i + 1]) if i + 1 < len(lines) else None
            md = _DATE.match(lines[i + 3]) if i + 3 < len(lines) and lines[i + 2].startswith("=========date") else None
            if mu and md:
                d.anchor_up = float(mu.group(1))
                d.anchor_epoch = _wall_epoch(int(md.group(6)), MONTHS.get(md.group(1), 0) or 1, int(md.group(2)),
                                             int(md.group(3)), int(md.group(4)), int(md.group(5)), tz_hours)
    if header_epoch is None and d.anchor_epoch is None:
        raise DiagError("no collection time in the dump")
    d.collect_epoch = d.anchor_epoch if d.anchor_epoch is not None else header_epoch
    if legacy and d.collect_epoch > now + FUTURE_S:      # the whole dump was taken while the camera still printed UTC+3
        return parse(text, tz_hours + LEGACY_HOURS)
    if d.anchor_epoch is None:      # fall back: header date paired with the first kernel line (a lower bound only)
        for l in lines:
            m = _KERNEL.match(l)
            if m:
                d.anchor_up, d.anchor_epoch = float(m.group(1)), header_epoch
                break
    cyear = dt.datetime.fromtimestamp(d.collect_epoch + tz_hours * 3600, dt.timezone.utc).year

    block, enc, in_tcp_hdr = "header", None, False
    per_second = collections.Counter()
    for l in lines:
        if not l:
            continue
        if l == "***maintain_end***":
            break
        mb = _BLOCK.match(l)
        if mb:
            block = mb.group(1)
            d.blocks.append(block)
            enc = None
            continue
        module = module_of(block)

        # counters (not log lines)
        me = _ENC_BLOCK.search(l)
        if me:
            enc = me.group(1)
        elif enc is not None and (m := _ENC_LOST.match(l)):
            d.enc_lost[enc] = int(m.group(1))
        if in_tcp_hdr:
            in_tcp_hdr = False
            f = l.split()
            if f and f[0] == "Tcp:" and len(f) > 12 and f[12].isdigit():
                d.retrans_segs = int(f[12])        # Tcp: ... InSegs OutSegs RetransSegs ...
        elif _RETRANS_HDR.match(l):
            in_tcp_hdr = True
        m = _NETSTAT.match(l)
        if m:
            d.rtsp_sessions += 1
            d.rtsp_sendq_max = max(d.rtsp_sendq_max or 0, int(m.group(1)))
        if "FLD start!" in l:
            d.fld_starts += 1
        elif "FLD end!" in l:
            d.fld_ends += 1

        # timestamp
        kind, rawts, epoch = "none", None, None
        if (m := _KERNEL.match(l)):
            kind, rawts = "kernel", m.group(1)
            if d.anchor_up is not None:
                epoch = d.anchor_epoch + (float(rawts) - d.anchor_up)
        elif (m := _WALL.match(l)):
            kind, rawts = "wall", "%s-%s-%s %s:%s:%s" % m.groups()
            epoch = _wall_epoch(*(int(x) for x in m.groups()), tz_hours)
        elif (m := _SYSLOG.match(l)) and m.group(1) in MONTHS:
            kind, rawts = "wall", l[:m.end()].strip()
            epoch = _wall_epoch(cyear, MONTHS[m.group(1)], int(m.group(2)), int(m.group(3)), int(m.group(4)),
                                int(m.group(5)), tz_hours)
            if epoch is not None and epoch > d.collect_epoch + 86400:    # December line seen in January
                epoch = _wall_epoch(cyear - 1, MONTHS[m.group(1)], int(m.group(2)), int(m.group(3)),
                                    int(m.group(4)), int(m.group(5)), tz_hours)
        elif (m := _BRACKET.match(l)):
            kind, rawts = "wall", "%s-%s-%s %s:%s:%s" % m.groups()
            epoch = _wall_epoch(*(int(x) for x in m.groups()), tz_hours)
        if legacy and kind == "wall" and epoch is not None and epoch > d.collect_epoch + FUTURE_S:
            epoch -= LEGACY_HOURS * 3600                 # stamped before the zone change, read as UTC it would be in the future
        timestamped = kind != "none" and epoch is not None
        reason = classify(l, timestamped)
        if reason:
            rec = Rec(block, module, kind if timestamped else "none", rawts, epoch if timestamped else None, l, reason)
            if timestamped:
                rec.seq = per_second[int(epoch)]
                per_second[int(epoch)] += 1
            d.kept.append(rec)
    return d


def _crc(text):
    return "%08x" % (binascii.crc32(text.encode("utf-8", "replace")) & 0xFFFFFFFF)


def plan(dump, state, max_age_s, now_epoch, drop_kernel=False):
    """Compare the kept lines with the state. Returns (new_lines, bookkeeping).

    drop_kernel: the SSH poll delivers the kernel lines (dmesg), so lines in kernel format are left out here
    (neither sent nor remembered); the dump keeps them only as the fallback while the SSH poll is not healthy.

    new_lines: [(epoch, module, text)] sorted by time. Untimestamped lines are folded to one line per distinct text
    ("... [xN]") stamped with the collection time. bookkeeping: counters for the report and the updated "seen" map,
    to be stored only after the push succeeded.
    """
    seen = state.get("seen", {})
    boot = state.get("boot", 0)
    last_up = state.get("last_uptime")
    if dump.anchor_up is not None and last_up is not None and dump.anchor_up < last_up:
        boot += 1                                  # uptime went backwards: the camera rebooted since the last dump
    groups = collections.OrderedDict()             # key -> [rec, ...], one per occurrence in the dump
    for r in dump.kept:
        if drop_kernel and r.kind == "kernel":
            continue
        if r.kind == "kernel":
            key = "k|%d|%s|%s" % (boot, r.raw, _crc(r.text))
        elif r.kind == "wall":
            key = "w|%d|%s" % (int(r.epoch), _crc(r.text))
            if now_epoch < LEGACY_UNTIL and key not in seen:
                old = "w|%d|%s" % (int(r.epoch - LEGACY_HOURS * 3600), _crc(r.text))
                if old in seen:                          # sent before the zone change with its old-zone time: same line
                    r.epoch -= LEGACY_HOURS * 3600
                    key = old
        else:
            key = "u|%s|%s" % (r.module, _crc(r.text))
        groups.setdefault(key, []).append(r)
    out, too_old, new_total = [], 0, 0
    for key, recs in groups.items():
        count, r = len(recs), recs[0]
        prev = seen.get(key, [0, 0])[0]
        delta = max(0, count - prev)
        if r.kind == "none":
            if delta:
                new_total += delta
                out.append((dump.collect_epoch, r.module, r.text + (" [x%d]" % delta if delta > 1 else ""), r))
            continue
        if r.epoch is None:
            continue
        if delta:
            if now_epoch - r.epoch > max_age_s:
                too_old += delta                    # Loki would reject it; it is only counted
                continue
            new_total += delta
            # the later occurrences are the new ones; r.epoch carries the zone-change correction of the whole group
            out.extend((r.epoch, r.module, r.text, x) for x in recs[-delta:])
    out.sort(key=lambda x: (x[0], x[3].seq))       # Alloy joins continuation lines in the order of arrival
    new_seen = dict(seen)
    for key, recs in groups.items():
        count, r = len(recs), recs[0]
        if r.kind != "none" and r.epoch is not None and now_epoch - r.epoch > max_age_s:
            continue
        new_seen[key] = [max(count, seen.get(key, [0, 0])[0]), dump.collect_epoch]
    cutoff = now_epoch - SEEN_PRUNE_S
    new_seen = {k: v for k, v in new_seen.items() if v[1] >= cutoff}
    return out, {"new": new_total, "too_old": too_old, "seen": new_seen, "boot": boot}


def loki_payload(lines):
    """Group [(epoch, module, text, ...)] into a push body for the Alloy push input (40-push.alloy): raw labels producer/name only,
    Alloy masks secrets and sets site=hutor device=camera-hutor source=camera service_name=camera-<module>."""
    by = collections.OrderedDict()
    for item in lines:
        epoch, module, text = item[0], item[1], item[2]
        rec = item[3] if len(item) > 3 else None
        seq = rec.seq if isinstance(rec, Rec) else 0
        by.setdefault(module, []).append([str(int(epoch * 1e9) + seq), text])
    streams = [{"stream": {"producer": "camera", "name": m}, "values": v}
               for m, v in by.items()]
    return {"streams": streams}


def metric_samples(dump, camera="hutor"):
    lab = {"camera": camera}
    s = [("hutor_cam_diag_fld_pairs", dict(lab), dump.fld_starts)]
    for chn, v in sorted(dump.enc_lost.items()):
        s.append(("hutor_cam_enc_lost_frame_total", dict(lab, chn=chn), v))
    if dump.retrans_segs is not None:
        s.append(("hutor_cam_tcp_retrans_segs", dict(lab), dump.retrans_segs))
    if dump.rtsp_sendq_max is not None:
        s.append(("hutor_cam_rtsp_sendq_max_bytes", dict(lab), dump.rtsp_sendq_max))
    s.append(("hutor_cam_rtsp_sessions", dict(lab), dump.rtsp_sessions))
    return s


def snapshot_line(dump):
    """One synthetic line per dump with the counters, stamped with the collection time."""
    enc = ",".join("%s:%d" % kv for kv in sorted(dump.enc_lost.items()))
    return ("diag snapshot enc_total_lost=[%s] fld_pairs=%d retrans_segs=%s rtsp_sendq_max=%s rtsp_sessions=%d"
            % (enc, dump.fld_starts, dump.retrans_segs, dump.rtsp_sendq_max, dump.rtsp_sessions))


def top_patterns(dump, n=5):
    c = collections.Counter((r.reason, shape(r.text)) for r in dump.kept)
    return c.most_common(n)


# -- state file --
def load_state(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save_state(path, state):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(state), encoding="utf-8")
    tmp.replace(p)
