"""Offline consistency checks of the halog_agent manifest (needs PyYAML, Pillow)."""
import os, re, sys
import yaml
from PIL import Image

D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = yaml.safe_load(open(os.path.join(D, "config.yaml"), encoding="utf-8"))
tr = yaml.safe_load(open(os.path.join(D, "translations", "en.yaml"), encoding="utf-8"))
log = open(os.path.join(D, "CHANGELOG.md"), encoding="utf-8").read()
fails = []

def check(ok, msg):
    if not ok:
        fails.append(msg)

check(cfg["slug"] == "halog_agent", "slug")
check(re.search(r"^## " + re.escape(cfg["version"]) + r"$", log, re.M) is not None, "CHANGELOG top entry")
check(cfg["image"] == "ghcr.io/dimabutenko/halog-agent", "image")
check(cfg["arch"] == ["aarch64"], "arch")
check("init" not in cfg, "init must stay default")
for bad in ("privileged", "host_network", "devices", "docker_api", "hassio_api", "ingress", "ports", "watchdog"):
    check(bad not in cfg, "forbidden key " + bad)
check(cfg.get("homeassistant_api") is True, "homeassistant_api: the device registry needs it")
check(set(cfg["map"]) == {"addon_config:rw", "homeassistant_config:ro"}, "map")
opts, schema = cfg["options"], cfg["schema"]
check(set(opts) <= set(schema), "option without schema")
for k in schema:
    check(k in tr["configuration"], "no translation for " + k)
for k in ("vikunja_token", "vikunja_project_id"):
    check(schema[k].endswith("?") and k not in opts, k + " must be optional")
check(re.match(schema["agent_schedule_daily_at"][6:-1], opts["agent_schedule_daily_at"]) is not None, "schedule default")
check(opts["agent_reviewer"] in ("on", "off"), "reviewer default")
check(Image.open(os.path.join(D, "icon.png")).size == (128, 128), "icon size")
check(Image.open(os.path.join(D, "logo.png")).size == (250, 100), "logo size")
for f in ("README.md", "DOCS.md"):
    check(os.path.exists(os.path.join(D, f)), f)
if fails:
    print("FAIL:", *fails, sep="\n  ")
    sys.exit(1)
print("OK")
