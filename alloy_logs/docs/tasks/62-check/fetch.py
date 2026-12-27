# Recent real log lines with the labels the journal source would give them, and the real journal block. Never printed.
# Run from a temporary folder which holds 59-spike/ha.py (and delete the folder afterwards).
import io, json, re, urllib.request, zipfile, ha
def logs(path, n=300):
    h = {"Authorization": "Bearer " + ha.TOKEN, "Range": f"entries=:-{n-1}:{n}", "Accept": "text/plain"}
    return ha.get(ha.URL + "/", h, f"api/hassio/{path}/logs", 60).read().decode(errors="replace").splitlines()
[addons] = ha.supervisor(("get", "/addons"))
sources = [("core", "homeassistant"), ("supervisor", "hassio_supervisor")]
sources += [("addons/" + a["slug"], "addon_" + a["slug"]) for a in addons["addons"] if a.get("state") == "started"]
streams, failed = [], 0
for path, container in sources:
    try: lines = [l for l in logs(path) if l]
    except Exception: failed += 1; continue
    streams.append([{"labels": {"container_name": container, "syslog_identifier": container, "journal_priority": "6"}, "line": l} for l in lines])
# Interleave the sources, keeping the order inside each.
out = [s[i] for i in range(max(map(len, streams))) for s in streams if i < len(s)]
json.dump(out, open("lines.json", "w", encoding="utf-8"))
print("sources", len(streams), "failed", failed, "lines", len(out), "mean chars", sum(len(e["line"]) for e in out) // len(out))
_, _, base, cookie = ha.connect()
zipped = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(urllib.request.Request(base + "pipeline/api/download", headers=cookie), timeout=30).read()))
text = "\n".join(zipped.read(n).decode("utf-8") for n in zipped.namelist() if n.endswith(".alloy"))
start = re.search(r'^loki\.process\s+"journal"\s*\{', text, re.M).start()
block = text[start:start + re.search(r"^\}", text[start:], re.M).end()]
block = re.sub(r"forward_to\s*=\s*\[[^\]]*\]", "forward_to = []", block, count=1)
open("journal.alloy", "w", encoding="utf-8").write(block + "\n")
print("block lines", block.count("\n"), "stage blocks", len(re.findall(r"^\s*stage\.\w+", block, re.M)),
      sorted({m: len(re.findall(r"^\s*stage\.%s\b" % m, block, re.M)) for m in re.findall(r"^\s*stage\.(\w+)", block, re.M)}.items()))
