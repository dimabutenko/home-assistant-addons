# Local only: does the sample run (all lines in one push) join lines in stage.multiline? Made-up lines.
import json, subprocess, time, urllib.request, sys
API = "http://127.0.0.1:13127/api/"
srv = subprocess.Popen(["./alloy-graph.exe", "-listen", "127.0.0.1:13127", "-config", ".", "-alloy",
    r"C:\Program Files\GrafanaLabs\Alloy\alloy-windows-amd64.exe", "-dryrun-min-mem", "0"], stderr=open("graph.log", "w"))
def call(path, body=None):
    r = urllib.request.Request(API + path, json.dumps(body).encode() if body else None, {"Content-Type": "application/json"})
    try: return json.load(urllib.request.urlopen(r, timeout=30))
    except urllib.error.HTTPError as e: sys.exit(e.read().decode())
def run(component, lines):
    started = time.time()
    job = call("dryrun/sample", {"component": component, "lines": lines})["id"]
    while True:
        s = call("dryrun/sample/" + job)
        if s["state"] != "running": break
        time.sleep(0.1)
    return job, s, time.time() - started
def block(wait, after=""):
    w = f'max_wait_time = "{wait}"\n' if wait else ""
    return 'loki.process "m" {\nforward_to = []\nstage.multiline {\nfirstline = "^start"\n%s}\n%s}' % (w, after)
L = lambda t, job="a": {"line": t, "labels": {"job": job}}
CASES = {
    "one block": [L("start 1"), L("  c1"), L("  c2")],
    "two blocks": [L("start 1"), L("  c1"), L("start 2"), L("  c2")],
    "two streams interleaved": [L("start A", "a"), L("start B", "b"), L("  cA", "a"), L("  cB", "b")],
    "no first line": [L("  c1"), L("  c2")],
}
try:
    time.sleep(0.5)
    for wait in sys.argv[1:]:
        for name, lines in CASES.items():
            job, s, t = run(block("" if wait == "default" else wait, 'stage.static_labels {\nvalues = {z = "1"}\n}\n'), lines)
            steps = s["steps"]
            shown = []
            for n in range(len(lines)):
                st = call(f"dryrun/sample/{job}/lines/{n}")["steps"]
                last = st[-1]
                shown.append("joined" if last.get("joined") else "dropped" if last.get("dropped") else repr(last["line"]))
            print(f"wait={wait:8} {name:24} {t:4.1f}s {s['state']} joined={steps[0]['joined']} dropped={steps[0]['dropped']} -> {shown}", flush=True)
finally:
    srv.kill()
