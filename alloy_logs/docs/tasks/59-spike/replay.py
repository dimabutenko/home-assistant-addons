# Sample run of 1, 5 and 20 recorded lines: time and peak memory. Argument: the backend binary (alloy-graph.exe, or a build
# with dryRunBatch and sampleBatch = 200 as graph-big.exe).
import sys, threading, time, psutil
# The start of multi.py: the backend and run(). The config folder cfg/ holds the *.alloy files.
src = open("multi.py").read().split("def block(")[0].replace('"-config", "."', '"-config", "cfg"').replace("./alloy-graph.exe", "./" + sys.argv[1])
exec(src)
time.sleep(0.5)
import lines
pool = lines.recorded(); block = open("journal.alloy", encoding="utf-8").read()
peak = [0]
def watch():
    me = psutil.Process(srv.pid)
    while srv.poll() is None:
        try:
            for c in me.children():
                peak[0] = max(peak[0], c.memory_info().peak_wset)
        except psutil.Error: pass
        time.sleep(0.05)
threading.Thread(target=watch, daemon=True).start()
for n in (1, 5, 20):
    for at in (0, len(pool) // 3, 2 * len(pool) // 3):
        peak[0] = 0
        job, s, t = run(block, pool[at:at + n])
        print(f"{sys.argv[1]:14} lines {n:2} at {at:4}: {t:5.1f}s {s['state']} prefixes {s['done']} peak {peak[0]/2**20:.0f} MiB {s['error']}", flush=True)
srv.kill()
