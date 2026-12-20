"""Prometheus text for VictoriaMetrics. Timestamps are milliseconds (only used for the backfill)."""
import bisect
import urllib.request

HOUR_MS = 3600 * 1000


def esc(v):
    return str(v).replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")


def line(name, labels, value, ts_ms=None):
    lab = ",".join('%s="%s"' % (k, esc(v)) for k, v in labels.items())
    return "%s{%s} %s%s" % (name, lab, value, "" if ts_ms is None else " %d" % ts_ms)


NAMES = {"in": ("mailalias_received_by_folder_total", "sender_domain", "mailalias_last_received_timestamp_seconds"),
         "out": ("mailalias_sent_total", "recipient_domain", "mailalias_last_sent_timestamp_seconds")}


def series_labels(direction, user, alias, dom, folder):
    """Incoming series carry the folder (inbox / spam / trash); outgoing ones do not."""
    name, peer_label, _ = NAMES[direction]
    lab = {"user": user, "alias": alias, peer_label: dom}
    if direction == "in":
        lab["folder"] = folder or "inbox"
    return lab


def live(totals, aliases_by_user, last_ms, poll_ok, last_poll_s, now_s):
    """Metrics of one cycle, no timestamps (VictoriaMetrics stamps them on arrival).

    totals: [(direction, user, alias, peer_domain, folder, count)]; aliases_by_user: {user: [alias]};
    last_ms: {(direction, user, alias): ms}; poll_ok: {user: 0/1}; last_poll_s: {user: epoch seconds of the last good poll}.
    """
    out = []
    for direction, user, alias, dom, folder, cnt in totals:
        out.append(line(NAMES[direction][0], series_labels(direction, user, alias, dom, folder), cnt))
    for user, aliases in sorted(aliases_by_user.items()):
        for alias in sorted(aliases):
            out.append(line("mailalias_alias_info", {"user": user, "alias": alias}, 1))
            for direction in ("in", "out"):
                out.append(line(NAMES[direction][2], {"user": user, "alias": alias},
                                int(last_ms.get((direction, user, alias), 0) // 1000)))
    for user, ok in sorted(poll_ok.items()):
        out.append(line("mailalias_poll_ok", {"user": user}, ok))
    for user, ts in sorted(last_poll_s.items()):
        out.append(line("mailalias_last_poll_timestamp_seconds", {"user": user}, int(ts)))
    out.append(line("mailalias_cycle_timestamp_seconds", {}, int(now_s)))
    return out


def backfill(rows, start_ms, now_ms, user):
    """Hourly cumulative history of the received/sent counters for one user.

    rows: [(direction, alias, peer_domain, folder, internal_ms)] oldest first. For every series the value at each full hour from
    start_ms to now_ms, starting with 0 so that increase() sees the first message.
    """
    series = {}
    for direction, alias, dom, folder, ms in rows:
        series.setdefault((direction, alias, dom, folder), []).append(ms)
    first = start_ms - start_ms % HOUR_MS
    out = []
    for (direction, alias, dom, folder), times in series.items():  # times are already sorted
        name = NAMES[direction][0]
        labels = series_labels(direction, user, alias, dom, folder)
        t = first
        while t <= now_ms:
            out.append(line(name, labels, bisect.bisect_right(times, t), t))
            t += HOUR_MS
    return out


def push(base_url, lines, chunk=20000):
    url = base_url.rstrip("/") + "/api/v1/import/prometheus"
    for i in range(0, len(lines), chunk):
        body = ("\n".join(lines[i:i + chunk]) + "\n").encode("utf-8")
        req = urllib.request.Request(url, data=body, method="POST", headers={"Content-Type": "text/plain"})
        with urllib.request.urlopen(req, timeout=60) as r:
            r.read()
