# Recorded [IN] messages of loki.process.journal as push lines. Real lines: never printed.
import json, re
def entry(text):
    m = re.match(r"\[IN\]: timestamp: (.*?), entry: (.*), labels: (\{.*?\}), structured_metadata: \{.*\}$", text, re.S)
    if not m: return None
    labels = {k: json.loads('"' + v + '"') for k, v in re.findall(r'(\w+)="((?:\\.|[^"\\])*)"', m[3])}
    return {"line": m[2], "labels": labels}
def recorded():
    out = [entry(m["text"]) for m in json.load(open("ha-ring.json", encoding="utf-8"))
           if m["component"] == "loki.process.journal" and m["text"].startswith("[IN]")]
    return [e for e in out if e]
