# Patch 4 on the real journal stages: CPU, volume, [OUT] with and without a step watcher, rebuilt lines, lost messages.
# Run after fetch.py from the same temporary folder. Lines are never printed. Argument: rates, trace or slow.
import collections, json, os, subprocess, sys, threading, time, urllib.request
ROOT = os.getcwd()
ALLOY = {"base": os.path.join(ROOT, "..", "alloy-base.exe"), "patch": os.path.join(ROOT, "..", "alloy-t.exe")}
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

def watch(query, chunks, pause):
    stream = urllib.request.urlopen(BASE + "/api/v0/web/debug/loki.process.journal" + query, timeout=60)
    def read():
        try:
            while True:
                c = stream.read1(1 << 12 if pause else 1 << 16)
                if not c: return
                chunks.append(c)
                if pause: time.sleep(pause)
        except Exception: pass
    threading.Thread(target=read, daemon=True).start()

def split(chunks):
    # The last part is empty or a message cut off by the end of the run.
    return b"".join(chunks).decode(errors="replace").split("|;|")[:-1]

# wait: a multiline block of 3 s is flushed up to 4.5 s later, and the stream is flushed once a second.
def run(binary, watchers, rate, total, pause=0, wait=12):
    p = subprocess.Popen([ALLOY[binary], "run", "--server.http.listen-addr=127.0.0.1:13130", f"--storage.path={ROOT}/data",
        "--disable-reporting", "load.alloy"], stdout=subprocess.DEVNULL, stderr=open("load.log", "w"))
    try:
        for _ in range(300):
            try: get("/-/ready"); break
            except Exception: time.sleep(0.1)
        stock, steps = [], []
        if "stock" in watchers: watch("", stock, 0)
        if "steps" in watchers: watch("?steps=1", steps, pause)
        time.sleep(0.3)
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
        time.sleep(wait)
        cpu, rss = metric("process_cpu_seconds_total") - c0, metric("process_resident_memory_bytes")
        dropped = metric("loki_process_dropped_lines_total")
        size = sum(map(len, steps))
        stock, steps = split(stock), split(steps)
    finally:
        p.kill(); p.wait()
    out = sum(m.startswith("[OUT]") for m in stock)
    msgs = [json.loads(m) for m in steps]
    lost = sum(m.get("lost", 0) for m in msgs)
    print(f"{binary:5} {'+'.join(watchers) or 'none':11} {sent/took:5.0f}/s lines {sent:5} cpu {100*cpu/took:5.1f}% core rss {rss/2**20:4.0f} MiB"
          f" | stock {len(stock):5} OUT {out:5} | steps {len(msgs):6} per line {len(msgs)/sent:5.1f} {size/sent/1024:5.1f} KiB lost {lost:6}"
          f" | dropped {dropped:4.0f}", flush=True)
    return stock, msgs

def check(stock, msgs):
    entries = collections.defaultdict(list)
    for m in msgs:
        if "id" in m: entries[m["id"]].append(m)
    gaps = sum([m["n"] for m in e] != list(range(len(e))) for e in entries.values())
    block = open("journal.alloy", encoding="utf-8").read()
    top = max(int(m["stage"].split(".")[0]) for m in msgs if "stage" in m)
    done = [e for e in entries.values() if e[-1]["stage"] == str(top) and "into" not in e[-1]]
    final = collections.Counter([v for m in e if "line" in m for v in [m["line"]]][-1] for e in done)
    out = collections.Counter(m.split(", entry: ", 1)[1].rsplit(", labels: {", 1)[0] for m in stock if m.startswith("[OUT]"))
    print(f"entries {len(entries)} | top stages {top} | with a gap {gaps} | reach the end {len(done)} | joined {sum('into' in e[-1] for e in entries.values())}"
          f" | final lines equal to [OUT] {sum((final & out).values())} of {sum(out.values())}")

if sys.argv[1] == "rates":
    for rate in (50, 300):
        for binary, watchers in (("base", ()), ("patch", ()), ("base", ("stock",)), ("patch", ("stock",)), ("patch", ("steps",)), ("patch", ("stock", "steps"))):
            run(binary, watchers, rate, rate * 20)
elif sys.argv[1] == "trace":
    run("patch", ("stock",), 100, 2000)
    check(*run("patch", ("stock", "steps"), 100, 2000))
else:
    # A reader of 40 KiB/s, then single pushes which are larger than the buffer.
    run("patch", ("steps",), 100, 1000, pause=0.1, wait=30)
    for total in (200, 1000, 5000):
        run("patch", ("steps",), total * 10, total)
