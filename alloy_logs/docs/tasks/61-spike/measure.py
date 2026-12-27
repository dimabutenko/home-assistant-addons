# The real journal stages with per-stage tracing: volume, losses, CPU, dropped lines. Lines are never printed.
import collections, json, os, re, subprocess, sys, threading, time, urllib.request
ALLOY = r"C:\temp\alloy60\alloy-t.exe"
ROOT = r"C:\temp\alloy60\run"
os.chdir(ROOT)
open("load.alloy", "w", encoding="utf-8").write('''livedebugging {
enabled = true
}
loki.source.api "in" {
http {
listen_address = "127.0.0.1"
listen_port = 13131
}
grpc {
listen_address = "127.0.0.1"
listen_port = 0
}
forward_to = [loki.process.journal.receiver]
}
''' + open("journal.alloy", encoding="utf-8").read())
POOL = json.load(open("lines.json", encoding="utf-8"))
BASE = "http://127.0.0.1:13130"
def get(path): return urllib.request.urlopen(BASE + path, timeout=30).read().decode()
def metric(name): return sum(float(l.rsplit(" ", 1)[1]) for l in get("/metrics").splitlines() if l.startswith(name))

def run(mode, watch, rate, total, dump=None):
    env = dict(os.environ, ALLOY_TRACE="" if mode == "off" else mode)
    p = subprocess.Popen([ALLOY, "run", "--server.http.listen-addr=127.0.0.1:13130", f"--storage.path={ROOT}/data-{mode}",
        "--disable-reporting", "load.alloy"], env=env, stdout=subprocess.DEVNULL, stderr=open("load.log", "w"))
    try:
        for _ in range(300):
            try: get("/-/ready"); break
            except Exception: time.sleep(0.1)
        chunks = []
        if watch:
            stream = urllib.request.urlopen(BASE + "/api/v0/web/debug/loki.process.journal", timeout=60)
            def read():
                try:
                    while True:
                        c = stream.read1(1 << 16)
                        if not c: return
                        chunks.append(c)
                except Exception: pass
            threading.Thread(target=read, daemon=True).start()
        c0, sent, batch = metric("process_cpu_seconds_total"), 0, max(1, rate // 10)
        t0 = time.time()
        while sent < total:
            n = min(batch, total - sent)
            now = time.time_ns()
            streams = [{"stream": e["labels"], "values": [[str(now + i), e["line"]]]}
                       for i, e in enumerate(POOL[(sent + j) % len(POOL)] for j in range(n))]
            urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:13131/loki/api/v1/push",
                json.dumps({"streams": streams}).encode(), {"Content-Type": "application/json"}), timeout=60).read()
            sent += n
            ahead = sent / rate - (time.time() - t0)
            if ahead > 0: time.sleep(ahead)
        took = time.time() - t0
        time.sleep(4)
        cpu, rss = metric("process_cpu_seconds_total") - c0, metric("process_resident_memory_bytes")
        dropped = metric("loki_process_dropped_lines_total")
    finally:
        p.kill(); p.wait()
    msgs = [m for m in b"".join(chunks).decode(errors="replace").split("|;|") if m]
    kinds = collections.Counter(m.split(" ")[0].rstrip(":") for m in msgs)
    bytes_ = sum(map(len, chunks))
    warn = "throughput is very high" in open("load.log", errors="replace").read()
    print(f"{mode:5} watch={watch:d} rate {sent/took:5.0f}/s lines {sent:5} cpu {100*cpu/took:5.1f}% core rss {rss/2**20:4.0f} MiB"
          f" | IN {kinds['[IN]']:5} OUT {kinds['[OUT]']:5} STEP {kinds['[STEP']:7} per line {kinds['[STEP']/sent:6.1f} msg {bytes_/sent/1024:6.1f} KiB"
          f" | dropped {dropped:4.0f} overflow {warn:d}", flush=True)
    if dump: json.dump(msgs, open(dump, "w", encoding="utf-8"))

if sys.argv[1] == "rates":
    for rate in (5, 50, 300):
        for mode, watch in (("off", False), ("off", True), ("delta", False), ("delta", True), ("full", True)):
            run(mode, watch, rate, rate * 20)
else:
    run("delta", True, 20, 2000, "trace.json")
