"""Offline consistency checks of the alloy_logs add-on (needs PyYAML, Pillow; `sh` for the syntax check of run.sh)."""
import os, re, shutil, subprocess, sys, tempfile
import yaml
from PIL import Image

D = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cfg = yaml.safe_load(open(os.path.join(D, "config.yaml"), encoding="utf-8"))
tr = yaml.safe_load(open(os.path.join(D, "translations", "en.yaml"), encoding="utf-8"))
log = open(os.path.join(D, "CHANGELOG.md"), encoding="utf-8").read()
docker = open(os.path.join(D, "Dockerfile"), encoding="utf-8").read()
run = open(os.path.join(D, "run.sh"), encoding="utf-8").read()
fails = []

def check(ok, msg):
    if not ok:
        fails.append(msg)

check(cfg["slug"] == "alloy_logs", "slug")
check(re.search(r"^## " + re.escape(cfg["version"]) + r"$", log, re.M) is not None, "CHANGELOG top entry")
check(set(cfg["arch"]) == {"aarch64", "amd64"}, "arch")
for bad in ("privileged", "host_network", "devices", "docker_api", "hassio_api", "homeassistant_api", "host_pid"):
    check(bad not in cfg, "forbidden key " + bad)
check(cfg["journald"] is True, "journald")
check(cfg["map"] == ["app_config:rw", "homeassistant_config:ro"], "map")
check(cfg["options"]["config_dir"] == "/config", "config_dir default")
check("12345" in cfg["watchdog"], "watchdog port")
check(cfg.get("ingress") is True and cfg.get("ingress_port") == 12345, "ingress on the Alloy UI port")
opts, schema = cfg["options"], cfg["schema"]
check(set(opts) == set(schema), "options vs schema")
for k in schema:
    check(k in tr["configuration"], "no translation for " + k)
check(opts["log_level"] in ("debug", "info", "warn", "error"), "log_level default")
images = re.findall(r"^FROM (\S+)", docker, re.M)
check(len(images) == 3 and all(re.search(r":\d+\.\d+(\.\d+)?(-\w+)*$", i) for i in images), "base images must be pinned")
check("npm ci" in docker and os.path.exists(os.path.join(D, "ui", "package-lock.json")), "UI built from the lockfile")
check(os.path.exists(os.path.join(D, "backend", "go.sum")) and "go mod download" in docker, "backend built from go.sum")
check(re.search(r"ARG ALLOY_VERSION=v\d+\.\d+\.\d+", docker) is not None, "Alloy version pinned")
check("sha256sum -c" in docker, "Alloy download must be checked")
nginx = open(os.path.join(D, "nginx.conf"), encoding="utf-8").read()
check("COPY nginx.conf /etc/nginx/nginx.conf" in docker and "nginx" in docker.split("libsystemd0")[1], "nginx installed and configured")
check("listen 12345;" in nginx and "172.30.32.2" in nginx and "deny all" in nginx, "nginx: Ingress port, Supervisor only")
check("127.0.0.1:12346" in nginx and "127.0.0.1:12346" in run, "Alloy behind nginx on 12346")
check("X-Ingress-Path".lower().replace("-", "_") in nginx and "sub_filter" in nginx, "nginx puts the Ingress prefix into <base>")
check("scrollIntoView" in nginx and "_top" in nginx and "ingress-fix.js" in nginx and "<script>" not in nginx and "</body>" in nginx, "nginx: target=_top links stay in the panel")
check("location /pipeline/ {" in nginx and "default-src 'self'" in nginx and "127.0.0.1:12347" in nginx, "nginx: pipeline page")
check("client_max_body_size 4m;" in nginx, "nginx: a whole config file fits into a save request")
check("alloy-graph" in run and "done &" in run, "run.sh: the backend restarts alone")
check("COPY run.sh /run.sh" in docker and os.path.exists(os.path.join(D, "run.sh")), "run.sh")
for var in ("LOKI_URL", "JOURNAL_PATH"):
    check("export" in run and var in run, "run.sh must export " + var)
check(re.search(r'EDITABLE=false\s+\[ "\$\{CONFIG_DIR%/\}" = /config \] && EDITABLE=true', run) is not None
      and '-editable="$EDITABLE"' in run, "run.sh: saving only for the default config folder")
for path in ("/-/reload", "/-/support"):
    check("location = %s { return 403; }" % path in nginx, "nginx: %s is blocked" % path)
sh = shutil.which("sh")
if sh:
    r = subprocess.run([sh, "-n", os.path.join(D, "run.sh")], capture_output=True, text=True)
    check(r.returncode == 0, "run.sh syntax: " + r.stderr)

    # The config folder step of run.sh, run on temporary folders.
    step = run.split("# BEGIN config folder\n")[1].split("# END config folder")[0]

    def start(root, config_dir):
        script = 'set -eu\nCONFIG_DIR="%s"\n%secho "DIR=$CONFIG_DIR"\n' % (config_dir, step)
        script = script.replace("/homeassistant/alloy", root + "/old").replace("/config", root + "/new")
        r = subprocess.run([sh, "-c", script], capture_output=True, text=True)
        check(r.returncode == 0, "config folder step: " + r.stderr)
        return r.stdout.strip().split("DIR=")[-1]

    def files(folder):
        return {n: open(os.path.join(folder, n)).read() for n in sorted(os.listdir(folder))}

    def put(folder, name, text):
        with open(os.path.join(folder, name), "w") as f:
            f.write(text)

    with tempfile.TemporaryDirectory() as tmp:
        root = tmp.replace("\\", "/")
        old, new = os.path.join(tmp, "old"), os.path.join(tmp, "new")
        os.mkdir(old)
        os.mkdir(new)
        check(start(root, root + "/old") == root + "/new" and files(new) == {}, "nothing to copy")
        put(old, "a.alloy", "a")
        put(old, "b c.alloy", "b")
        check(start(root, root + "/other") == root + "/other" and files(new) == {}, "custom folder: untouched")
        check(start(root, root + "/old/") == root + "/new" and files(new) == files(old), "first start copies")
        put(new, "a.alloy", "edited")
        os.remove(os.path.join(new, "b c.alloy"))
        start(root, root + "/new")
        check(files(new) == {"a.alloy": "edited"}, "second start copies nothing")
check(Image.open(os.path.join(D, "icon.png")).size == (128, 128), "icon size")
check(Image.open(os.path.join(D, "logo.png")).size == (250, 100), "logo size")
for f in ("README.md", "DOCS.md"):
    check(os.path.exists(os.path.join(D, f)), f)
if fails:
    print("FAIL:", *fails, sep="\n  ")
    sys.exit(1)
print("OK")
