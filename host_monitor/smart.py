#!/usr/bin/env python3
"""NVMe SMART -> VictoriaMetrics (victoria_url, /api/v1/import/prometheus, Prometheus text format), every interval_s seconds.

Only `nvme log smart` (read-only) is run. There are no labels: `source="host-monitor"` and `site="home"` come from the relabel rule 7 of
VictoriaMetrics (smart-home docs/vm-labels.md). The add-on log gets a line only for a problem: an error, or a growth of the counters that
means a reset / power loss of the drive (`WARN`). Nothing is written to Home Assistant or Loki on success.

Usage: smart.py [--once] [--dry]   (--once: one poll, then exit; --dry: print the text instead of pushing it)
"""
import json
import os
import subprocess
import sys
import time
import urllib.request

OPTS = {}
try:
    with open("/data/options.json") as f:
        OPTS = json.load(f)
except OSError:
    pass

DEV = os.environ.get("HM_DEV", OPTS.get("device", "/dev/nvme0"))
INTERVAL_S = int(os.environ.get("HM_SMART_INTERVAL", OPTS.get("interval_s", 300)))
VM = os.environ.get("HM_VM", OPTS.get("victoria_url", ""))
LAST_FILE = os.environ.get("HM_LAST", "/data/last_counters")
DRY = "--dry" in sys.argv
ONCE = "--once" in sys.argv
UNIT_BYTES = 512000  # one NVMe "data unit" = 1000 sectors of 512 bytes


def log(msg, level="INFO"):
    """One event = one line, "date time LEVEL message": line breaks inside a message (tool output) are folded."""
    text = " | ".join(x.strip() for x in str(msg).splitlines() if x.strip())
    print(time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()), level, text, flush=True)


def _num(d, key):
    v = d.get(key)
    return int(v) if isinstance(v, (int, float)) else 0


def samples(d):
    """nvme smart-log JSON (dict) -> [(metric, value)]. A missing field counts as 0, as the shell version did."""
    return [
        ("host_monitor_nvme_temperature_celsius", int(_num(d, "temperature") - 273.15)),  # nvme-cli reports Kelvin
        ("host_monitor_nvme_percentage_used", _num(d, "percent_used")),
        ("host_monitor_nvme_available_spare_percent", _num(d, "avail_spare")),
        ("host_monitor_nvme_critical_warning", _num(d, "critical_warning")),
        ("host_monitor_nvme_unsafe_shutdowns_total", _num(d, "unsafe_shutdowns")),
        ("host_monitor_nvme_power_cycles_total", _num(d, "power_cycles")),
        ("host_monitor_nvme_power_on_hours_total", _num(d, "power_on_hours")),
        ("host_monitor_nvme_media_errors_total", _num(d, "media_errors")),
        ("host_monitor_nvme_error_log_entries_total", _num(d, "num_err_log_entries")),
        ("host_monitor_nvme_host_read_commands_total", _num(d, "host_read_commands")),
        ("host_monitor_nvme_host_write_commands_total", _num(d, "host_write_commands")),
        ("host_monitor_nvme_data_read_bytes_total", _num(d, "data_units_read") * UNIT_BYTES),
        ("host_monitor_nvme_data_written_bytes_total", _num(d, "data_units_written") * UNIT_BYTES),
    ]


def prometheus_text(smp, ts_ms):
    return "".join("%s %d %d\n" % (m, v, ts_ms) for m, v in smp)


def read_smart():
    """-> dict, or raises RuntimeError. stderr is kept apart from the JSON: nvme-cli prints deprecation warnings there.
    `nvme log smart` is the new name, `nvme smart-log` the old one."""
    err = ""
    for cmd in (["nvme", "log", "smart", DEV, "-o", "json"], ["nvme", "smart-log", DEV, "-o", "json"]):
        try:
            p = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        except (OSError, subprocess.TimeoutExpired) as ex:
            err = str(ex)
            continue
        if p.returncode != 0:
            err = f"{p.stdout[:300]} {p.stderr[:300]}"
            continue
        try:
            return json.loads(p.stdout)
        except ValueError:
            err = f"not JSON: {p.stdout[:300]} {p.stderr[:300]}"
    raise RuntimeError(f"nvme smart log {DEV} failed: {err}")


def check_growth(d):
    """WARN when the counters grew between two polls (reset / power loss of the drive); state in LAST_FILE."""
    unsafe, cycles, errs = _num(d, "unsafe_shutdowns"), _num(d, "power_cycles"), _num(d, "num_err_log_entries")
    try:
        with open(LAST_FILE) as f:
            lu, lc, le = (int(x) for x in f.read().split()[:3])
    except (OSError, ValueError):
        lu, lc, le = unsafe, cycles, errs
    if unsafe > lu:
        log(f"the drive lost power or was reset: unsafe_shutdowns {lu} -> {unsafe}, power_cycles {lc} -> {cycles}", "WARN")
    if errs > le:
        log(f"error log entries of the drive grew: {le} -> {errs}", "WARN")
    if not DRY:
        try:
            with open(LAST_FILE, "w") as f:
                f.write(f"{unsafe} {cycles} {errs}\n")
        except OSError as ex:
            log(f"cannot write {LAST_FILE}: {ex}", "ERROR")


def push_vm(text):
    if DRY:
        print(text, end="")
        return
    if not VM:
        return
    req = urllib.request.Request(VM.rstrip("/") + "/api/v1/import/prometheus", data=text.encode(),
                                 method="POST", headers={"Content-Type": "text/plain"})
    try:
        urllib.request.urlopen(req, timeout=20).read()
    except Exception as ex:
        log(f"VictoriaMetrics push failed: {ex}", "ERROR")


def poll():
    try:
        d = read_smart()
    except RuntimeError as ex:
        log(f"{ex}", "ERROR")
        return
    push_vm(prometheus_text(samples(d), int(time.time() * 1000)))
    check_growth(d)


def main():
    log(f"NVMe SMART started: device={DEV} interval={INTERVAL_S}s vm={'dry-run' if DRY else (VM or 'off')}")
    while True:
        poll()
        if ONCE:
            return
        time.sleep(INTERVAL_S)


if __name__ == "__main__":
    main()
