# A: 5 min without recording, B: 5 min recording every component with live debugging, C: 3 min without.
import json, os, subprocess, time, re, ha
slug, info, base, h = ha.connect()
ids = [c["localID"] for c in json.load(ha.get(base, h, "api/v0/web/components")) if c.get("liveDebuggingEnabled")]
def snap():
    out = {"t": time.time()}
    for l in ha.get(base, h, "metrics").read().decode().splitlines():
        m = re.match(r'(process_cpu_seconds_total|process_resident_memory_bytes|go_memstats_heap_inuse_bytes)\s+(\S+)', l)
        if m: out[m[1]] = float(m[2])
        m = re.match(r'(loki_source_journal_target_lines_total|loki_source_syslog_entries_total|loki_source_api_entries_written)\{[^}]*\}\s+(\S+)', l)
        if m: out[m[1]] = float(m[2])
    s = ha.supervisor(("get", f"/addons/{slug}/stats"))[0]
    out["stats_cpu"], out["stats_mem"] = s["cpu_usage"] / 1e9, s["memory_usage"]
    return out
def phase(name, seconds):
    a, mem = snap(), []
    while time.time() - a["t"] < seconds:
        time.sleep(15); s = snap(); mem.append((s["stats_mem"], s["go_memstats_heap_inuse_bytes"]))
    d = s["t"] - a["t"]
    print(name, f"{d:.0f}s alloy {100*(s['process_cpu_seconds_total']-a['process_cpu_seconds_total'])/d:.2f}% core, container {100*(s['stats_cpu']-a['stats_cpu'])/d:.2f}% core, mem avg {sum(m for m,_ in mem)/len(mem)/2**20:.0f} MiB, heap avg {sum(x for _,x in mem)/len(mem)/2**20:.0f} MiB",
          {k.split('_')[2]: int(s[k]-a[k]) for k in a if k.startswith('loki_')}, flush=True)
phase("A baseline", 300)
env = dict(os.environ, SPIKE_COOKIE=h["Cookie"])
m0 = snap()
rec = subprocess.Popen(["./recorder.exe", "-base", base, "-components", ",".join(ids), "-seconds", "330", "-dump", "ha-ring.json"],
    env=env, stdout=open("ha-rec.json", "w"))
phase("B recording", 310)
rec.wait()
phase("C after", 180)
print(open("ha-rec.json").read())
log = ha.get(ha.URL, {"Authorization": "Bearer " + ha.TOKEN}, f"/api/hassio/addons/{slug}/logs").read().decode(errors="replace")
print("throughput warnings", log.count("data throughput is very high"), "panics", log.count("panic:"))
print("state", ha.supervisor(("get", f"/addons/{slug}/info"))[0]["state"])
