# Local only: the real journal stages fed with recorded lines at rising rates, without and with the recorder.
import json, re, subprocess, threading, time, urllib.request, os, sys, itertools, lines
ALLOY = r"C:\Program Files\GrafanaLabs\Alloy\alloy-windows-amd64.exe"
block = open("journal.alloy", encoding="utf-8").read()
block = re.sub(r"forward_to\s*=\s*\[[^\]]*\]", "forward_to = []", block, count=1)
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
''' + block + "\n")
pool = lines.recorded()
print("pool", len(pool), "lines, mean", sum(len(l["line"]) for l in pool) // len(pool), "chars", flush=True)
p = subprocess.Popen([ALLOY, "run", "--server.http.listen-addr=127.0.0.1:13130", "--storage.path=C:/temp/spike59/load-data",
    "--disable-reporting", "load.alloy"], stdout=subprocess.DEVNULL, stderr=open("load.log", "w"))
def get(path): return urllib.request.urlopen("http://127.0.0.1:13130" + path, timeout=30).read().decode()
for _ in range(200):
    try: get("/-/ready"); break
    except Exception: time.sleep(0.1)
def m(name):
    return sum(float(l.rsplit(" ", 1)[1]) for l in get("/metrics").splitlines() if l.startswith(name))
feed = itertools.cycle(pool)
def push(n):
    now = time.time_ns()
    streams = [{"stream": e["labels"], "values": [[str(now + i), e["line"]]]} for i, e in zip(range(n), feed)]
    urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:13131/loki/api/v1/push",
        json.dumps({"streams": streams}).encode(), {"Content-Type": "application/json"}), timeout=60).read()
def load(rate, seconds, record):
    total = int(rate * seconds) if rate else 0
    rec = None
    if record:
        rec = subprocess.Popen(["./recorder.exe", "-base", "http://127.0.0.1:13130/", "-components", "loki.process.journal",
            "-seconds", str(seconds * 3)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        rec.stderr.readline()
    c0, t0, sent, rss = m("process_cpu_seconds_total"), time.time(), 0, 0
    batch = max(1, rate // 10)
    while sent < total:
        push(min(batch, total - sent)); sent += min(batch, total - sent)
        ahead = sent / rate - (time.time() - t0)
        if ahead > 0: time.sleep(ahead)
    took = time.time() - t0
    time.sleep(3)
    cpu, rss = m("process_cpu_seconds_total") - c0, m("process_resident_memory_bytes")
    out = f"rate {rate:6} (real {sent/took:6.0f}/s) record={record:d} sent {sent:6} alloy cpu {cpu:5.2f}s ({100*cpu/took:5.1f}% core) rss {rss/2**20:4.0f} MiB"
    if rec:
        r = json.loads(rec.communicate()[0])
        c = r["counts"]["loki.process.journal"]
        out += f" | in {c.get('in',0):6} lost {sent-c.get('in',0):5} out {c.get('out',0):6} ring {r['kept']} msgs {r['keptBytes']>>10} KiB evicted {r['evicted']} rec cpu {r['cpuSeconds']:.2f}s heap {r['peakHeap']>>20} MiB"
    print(out, "alive", p.poll() is None, flush=True)
try:
    for record in (False, True, False, True, False, True):
        load(10, 20, record)
    for record in (False, True, False, True):
        load(100, 20, record)
    for record in (False, True):
        load(20000, 20, record)
    # One push of n lines at once, the recorder on.
    for n in (1000, 10000, 50000):
        rec = subprocess.Popen(["./recorder.exe", "-base", "http://127.0.0.1:13130/", "-components", "loki.process.journal",
            "-seconds", "20"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        rec.stderr.readline()
        push(n)
        c = json.loads(rec.communicate()[0])["counts"]["loki.process.journal"]
        print(f"burst {n:6}: in {c.get('in',0):6} lost {n-c.get('in',0)}", "alive", p.poll() is None, flush=True)
finally:
    p.kill(); p.wait()
print("throughput warning", "data throughput is very high" in open("load.log", errors="replace").read())
