# Local only: does Alloy survive closing a debug stream while lines flow?
import json, subprocess, threading, time, urllib.request, socket, sys, os, random
ALLOY = r"C:\Program Files\GrafanaLabs\Alloy\alloy-windows-amd64.exe"
os.chdir(r"C:\temp\spike59")
open("crash.alloy", "w").write('''livedebugging {
enabled = true
}
loki.source.api "in" {
http {
listen_address = "127.0.0.1"
listen_port = 13111
}
grpc {
listen_address = "127.0.0.1"
listen_port = 0
}
forward_to = [loki.process.p.receiver]
}
loki.process "p" {
forward_to = []
stage.static_labels {
values = {a = "b"}
}
}
''')
p = subprocess.Popen([ALLOY, "run", "--server.http.listen-addr=127.0.0.1:13110", "--storage.path=C:/temp/spike59/crash-data",
    "--disable-reporting", "crash.alloy"], stdout=subprocess.DEVNULL, stderr=open("crash.log", "w"))
def get(path): return urllib.request.urlopen("http://127.0.0.1:13110" + path, timeout=10)
for _ in range(100):
    try: get("/-/ready"); break
    except Exception: time.sleep(0.1)
stop = False
line = "x" * int(sys.argv[1])
def push():
    while not stop and p.poll() is None:
        body = json.dumps({"streams": [{"stream": {"job": "t"}, "values": [[str(time.time_ns()), line] for _ in range(500)]}]}).encode()
        try: urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:13111/loki/api/v1/push", body, {"Content-Type": "application/json"}), timeout=10).read()
        except Exception: pass
t = threading.Thread(target=push); t.start()
n = 0
try:
    while n < int(sys.argv[2]) and p.poll() is None:
        r = get("/api/v0/web/debug/loki.process.p")
        r.read(1000)
        time.sleep(random.random() * 0.05)
        r.close()
        n += 1
except Exception as e:
    print("request failed:", type(e).__name__)
time.sleep(1)
print("line bytes", sys.argv[1], "closes", n, "alloy alive", p.poll() is None)
stop = True; t.join()
p.kill(); p.wait()
for l in open("crash.log", errors="replace"):
    if l.startswith(("panic", "fatal")): print(l.strip())
