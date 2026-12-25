#!/usr/bin/env python3
"""Per-container memory / swap / disk / network collector for the Host Monitor add-on.

Read-only. Needs `host_pid` (sees every process of the host) and `docker_api` (container id -> name).
Every SAMPLE_S seconds it reads /proc/<pid>/{status,cgroup,io} of all processes and sums them per Docker
container; every INTERVAL_S seconds it writes one logfmt line per container to Loki (labels site/device/source="host-monitor"/service_name=<container>):

  mem_mb swap_mb          memory (cgroup, includes the page cache of the container) and swap of the container right now (-1: not readable)
  rss_mb                  sum of the RSS of its processes (shared pages are counted once per process)
  mem_peak_mb swap_peak_mb  the highest value seen at any sample inside the interval (catches short spikes)
  peak_since_start_mb     the kernel's own high-water mark of the container (memory.peak)
  procs                   number of processes
  disk_read_mb disk_write_mb  bytes the processes read from / wrote to block devices during the interval
  net_rx_kb net_tx_kb     traffic of the container network namespace during the interval (not for host-network containers)

The figures the Grafana panels use are ALSO pushed to VictoriaMetrics (victoria_url, /api/v1/import/prometheus, Prometheus text format) as
host_monitor_*_bytes gauges and host_monitor_*_bytes_total counters with the single label container=<name> (source/site are set by the
VM relabel rules, rule 7 of smart-home instances/home/vm/relabel.yml). The counters sum the per-interval deltas since the collector start.
A value that is not readable (-1 above) is not pushed at all.

Usage: collector.py [--once] [--dry]   (--once: one interval, then exit; --dry: print instead of pushing to Loki)
"""
import http.client
import json
import os
import re
import socket
import sys
import time
import urllib.request

OPTS = {}
try:
    with open("/data/options.json") as f:
        OPTS = json.load(f)
except OSError:
    pass

LOKI = os.environ.get("HM_LOKI", OPTS.get("loki_url", ""))
VM = os.environ.get("HM_VM", OPTS.get("victoria_url", ""))
INTERVAL_S = int(os.environ.get("HM_INTERVAL", OPTS.get("metrics_interval_s", 60)))
SAMPLE_S = int(os.environ.get("HM_SAMPLE", OPTS.get("metrics_sample_s", 10)))
DOCKER_SOCK = "/run/docker.sock"
DRY = "--dry" in sys.argv
ONCE = "--once" in sys.argv
CG_RE = re.compile(r"docker-([0-9a-f]{64})\.scope")
HOST_NET = None


def log(msg):
    print(time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()), msg, flush=True)


class _Unix(http.client.HTTPConnection):
    def __init__(self, path):
        super().__init__("localhost")
        self._path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(10)
        self.sock.connect(self._path)


def container_names():
    """container id (64 hex) -> short name, e.g. addon_ccab4aaf_frigate -> ccab4aaf_frigate"""
    try:
        c = _Unix(DOCKER_SOCK)
        c.request("GET", "/containers/json")
        data = json.loads(c.getresponse().read())
    except Exception as ex:  # docker api unavailable: ids are still unique, names fall back to the id prefix
        log(f"WARN: docker api: {ex}")
        return {}
    out = {}
    for item in data:
        name = (item.get("Names") or ["/?"])[0].lstrip("/")
        out[item["Id"]] = re.sub(r"^addon_", "", name)
    return out


def read(path):
    try:
        with open(path) as f:
            return f.read()
    except OSError:
        return ""


def scan(names):
    """-> {container: {rss, swap, procs, top, top_kb, rd, wr, pid0}} for this instant, plus per-pid io counters."""
    res = {}
    io_now = {}
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        status = read(f"/proc/{pid}/status")
        if not status:
            continue
        m = CG_RE.search(read(f"/proc/{pid}/cgroup"))
        cid = m.group(1) if m else None
        key = names.get(cid, cid[:12]) if cid else "host"
        rss = re.search(r"^VmRSS:\s+(\d+)", status, re.M)
        swap = re.search(r"^VmSwap:\s+(\d+)", status, re.M)
        if not rss:  # kernel thread
            continue
        rss, swap = int(rss.group(1)), int(swap.group(1)) if swap else 0
        comm = re.search(r"^Name:\s+(\S+)", status, re.M)
        cmd = read(f"/proc/{pid}/cmdline").replace("\0", " ").strip()
        label = comm.group(1) if comm else "?"
        # python / node / java children are told apart by their module, e.g. "python3 -m frigate.output"
        mm = re.search(r"-m\s+(\S+)", cmd)
        if mm:
            label = mm.group(1)
        d = res.setdefault(key, {"rss": 0, "swap": 0, "procs": 0, "top": "", "top_kb": 0, "pid0": int(pid), "pids": [], "cid": cid})
        if len(d["pids"]) < 8:
            d["pids"].append(int(pid))
        d["rss"] += rss
        d["swap"] += swap
        d["procs"] += 1
        d["pid0"] = min(d["pid0"], int(pid))
        if rss + swap > d["top_kb"]:
            d["top"], d["top_kb"] = label, rss + swap
        io = read(f"/proc/{pid}/io")
        if io:
            r = re.search(r"^read_bytes:\s+(\d+)", io, re.M)
            w = re.search(r"^write_bytes:\s+(\d+)", io, re.M)
            if r and w:
                io_now[pid] = (key, int(r.group(1)), int(w.group(1)))
    return res, io_now


def cg(d, name, host_pid):
    """A cgroup v2 value of a container, read through a process root (needs SYS_PTRACE). Most containers see their own
    cgroup as /sys/fs/cgroup; the ones with the host cgroup namespace (Home Assistant, Supervisor, Music Assistant) are
    read through the real cgroup root of a host process instead."""
    paths = [f"/proc/{p}/root/sys/fs/cgroup/{name}" for p in d["pids"]]
    if host_pid and d["cid"]:
        paths.append(f"/proc/{host_pid}/root/sys/fs/cgroup/system.slice/docker-{d['cid']}.scope/{name}")
    for path in paths:
        v = read(path).strip()
        if v.isdigit():
            return int(v)
    return None


def netns(pid):
    try:
        return os.readlink(f"/proc/{pid}/ns/net")
    except OSError:
        return None


def net_bytes(pid):
    rx = tx = 0
    for line in read(f"/proc/{pid}/net/dev").splitlines()[2:]:
        name, _, rest = line.partition(":")
        if name.strip() == "lo":
            continue
        f = rest.split()
        if len(f) >= 9:
            rx += int(f[0])
            tx += int(f[8])
    return rx, tx


def loki_streams(lines, ts):
    """One stream per container line. Raw input labels only (producer, name): the Alloy push input (40-push.alloy) masks secrets
    and sets the final labels site="home" device="ha-host" source="host-monitor" service_name=<container>."""
    return [{"stream": {"producer": "host-monitor", "name": k},
             "values": [[ts, v]]} for k, v in lines]


def _esc(v):
    return str(v).replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")


def vm_samples(k, d, peak_k, tot):
    """-> [(metric, container, value)] for one container. Not readable (None) is left out. tot = running totals
    {"rd", "wr", "rx", "tx"} (rx/tx None for host-network containers)."""
    swap_b = d.get("cg_swap") if d.get("cg_swap") is not None else d["swap"] * 1024
    out = [("host_monitor_swap_bytes", swap_b),
           ("host_monitor_memory_peak_bytes", peak_k["mem"] or None),
           ("host_monitor_memory_peak_since_start_bytes", d.get("cg_peak")),
           ("host_monitor_disk_read_bytes_total", tot["rd"]),
           ("host_monitor_disk_write_bytes_total", tot["wr"]),
           ("host_monitor_net_rx_bytes_total", tot.get("rx")),
           ("host_monitor_net_tx_bytes_total", tot.get("tx"))]
    return [(m, k, v) for m, v in out if v is not None]


def prometheus_text(samples, ts_ms):
    return "".join('%s{container="%s"} %d %d\n' % (m, _esc(k), v, ts_ms) for m, k, v in samples)


def push_vm(samples):
    text = prometheus_text(samples, int(time.time() * 1000))
    if DRY or not VM:
        if DRY:
            print(text, end="")
        return
    req = urllib.request.Request(VM.rstrip("/") + "/api/v1/import/prometheus", data=text.encode(),
                                 method="POST", headers={"Content-Type": "text/plain"})
    try:
        urllib.request.urlopen(req, timeout=20).read()
    except Exception as ex:
        log(f"ERROR: VictoriaMetrics push failed: {ex}")


def push(lines):
    if DRY or not LOKI:
        for k, v in lines:
            print(k, v)
        return
    ts = f"{int(time.time())}000000000"
    streams = loki_streams(lines, ts)
    req = urllib.request.Request(LOKI, data=json.dumps({"streams": streams}).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(req, timeout=10).read()
    except Exception as ex:
        log(f"ERROR: Loki push failed: {ex}")


def main():
    global HOST_NET
    HOST_NET = netns(1)
    log(f"collector started: interval={INTERVAL_S}s sample={SAMPLE_S}s loki={'dry-run' if DRY else (LOKI or 'off')} vm={'dry-run' if DRY else (VM or 'off')}")
    names = container_names()
    names_at = time.time()
    last_io, _ = {}, None
    _, first_io = scan(names)
    last_io = {pid: (r, w) for pid, (k, r, w) in first_io.items()}  # counters since process start are not this interval
    net_last = {}
    totals = {}  # container -> running totals since the collector start (counters for VictoriaMetrics)
    while True:
        peak = {}
        disk = {}
        end = time.time() + INTERVAL_S
        last = {}
        while True:
            if time.time() - names_at > 300:
                names, names_at = container_names(), time.time()
            cur, io_now = scan(names)
            if any(k.startswith("?") or re.fullmatch(r"[0-9a-f]{12}", k) for k in cur):
                names, names_at = container_names(), time.time()  # a new container: refresh the id -> name map
            hp = (cur.get("host") or {}).get("pid0")
            for k, d in cur.items():
                if k != "host":
                    d["cg_mem"] = cg(d, "memory.current", hp)
                    d["cg_swap"] = cg(d, "memory.swap.current", hp)
                    d["cg_peak"] = cg(d, "memory.peak", hp)
                p = peak.setdefault(k, {"rss": 0, "swap": 0, "mem": 0})
                p["rss"] = max(p["rss"], d["rss"])
                p["swap"] = max(p["swap"], d.get("cg_swap") or d["swap"] * 1024)
                p["mem"] = max(p["mem"], d.get("cg_mem") or 0)
            for pid, (k, r, w) in io_now.items():
                pr, pw = last_io.get(pid, (0, 0))
                dr, dw = (r - pr, w - pw) if r >= pr and w >= pw else (r, w)
                t = disk.setdefault(k, [0, 0])
                t[0] += dr
                t[1] += dw
            last_io = {pid: (r, w) for pid, (k, r, w) in io_now.items()}
            last = cur
            if time.time() + SAMPLE_S > end:
                break
            time.sleep(SAMPLE_S)
        lines = []
        vm = []
        for k, d in sorted(last.items()):
            net = ""
            tot = totals.setdefault(k, {"rd": 0, "wr": 0})
            drx = dtx = None
            ns = netns(d["pid0"])
            if k != "host" and ns and ns != HOST_NET:
                rx, tx = net_bytes(d["pid0"])
                prx, ptx = net_last.get(k, (rx, tx))
                drx, dtx = max(rx - prx, 0), max(tx - ptx, 0)
                net = f" net_rx_kb={drx // 1024} net_tx_kb={dtx // 1024}"
                tot["rx"], tot["tx"] = tot.get("rx", 0) + drx, tot.get("tx", 0) + dtx
                net_last[k] = (rx, tx)
            rd, wr = disk.get(k, [0, 0])
            tot["rd"] += rd
            tot["wr"] += wr
            vm += vm_samples(k, d, peak[k], tot)
            mb = lambda v: "-1" if v is None else str(v // 1048576)
            swap_b = d.get("cg_swap") if d.get("cg_swap") is not None else d["swap"] * 1024
            lines.append((k, "mem_mb={} swap_mb={} rss_mb={} mem_peak_mb={} swap_peak_mb={} peak_since_start_mb={} procs={} "
                          "disk_read_mb={} disk_write_mb={}{}".format(
                              mb(d.get("cg_mem")), swap_b // 1048576, d["rss"] // 1024, mb(peak[k]["mem"] or None),
                              peak[k]["swap"] // 1048576, mb(d.get("cg_peak")), d["procs"],
                              rd // 1048576, wr // 1048576, net)))
        push(lines)
        push_vm(vm)
        if ONCE:
            return
        # the loop above already slept for the interval


if __name__ == "__main__":
    main()
