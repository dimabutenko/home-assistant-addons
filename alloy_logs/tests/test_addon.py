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
check(cfg["arch"] == ["aarch64"], "arch")
for bad in ("privileged", "host_network", "devices", "docker_api", "hassio_api", "homeassistant_api", "host_pid"):
    check(bad not in cfg, "forbidden key " + bad)
check(cfg["journald"] is True, "journald")
check(cfg["map"] == ["app_config:rw"], "map")
check(cfg["options"]["config_dir"] == "/config", "config_dir default")
check(run.count("/homeassistant") == 1, "run.sh: nothing is read from the HA config folder")
check("12345" in cfg["watchdog"], "watchdog port")
check(cfg.get("ingress") is True and cfg.get("ingress_port") == 12345, "ingress port")
opts, schema = cfg["options"], cfg["schema"]
check(set(opts) == set(schema), "options vs schema")
for k in schema:
    check(k in tr["configuration"], "no translation for " + k)
check(opts["log_level"] in ("debug", "info", "warn", "error"), "log_level default")
images = re.findall(r"^FROM (\S+)", docker, re.M)
check(len(images) == 3 and all(re.search(r":\d+\.\d+(\.\d+)?(-\w+)*$", i) for i in images), "base images must be pinned")
check("npm ci" in docker and "COPY web/package.json web/package-lock.json" in docker
      and os.path.exists(os.path.join(D, "web", "package-lock.json")), "page built from the lockfile")
check(os.path.exists(os.path.join(D, "backend", "go.sum")) and "go mod download" in docker, "backend built from go.sum")
check(re.search(r"ARG ALLOY_VERSION=v\d+\.\d+\.\d+", docker) is not None, "Alloy version pinned")
check("sha256sum -c" in docker, "Alloy download must be checked")
check(re.search(r"^ARG ALLOY_SHA256=[0-9a-f]{64}$", docker, re.M) is not None, "Alloy binary pinned by sha256")
release = dict(re.findall(r"^([A-Z_]+)=(\S+)", open(os.path.join(D, "alloy-patches", "release.env"), encoding="utf-8").read(), re.M))
check(re.search(r"^ARG ALLOY_VERSION=%s$" % re.escape(release["ALLOY_TAG"]), docker, re.M) is not None, "ALLOY_VERSION matches release.env")
# A new patch level is released before the Dockerfile can pin its checksum, so the Dockerfile may be one level behind.
level = int(release["PATCH_LEVEL"])
pinned = re.search(r"^ARG ALLOY_PATCH_LEVEL=(\d+)$", docker, re.M)
check(pinned is not None and int(pinned[1]) in (level, level - 1), "ALLOY_PATCH_LEVEL matches release.env or is one behind")
nginx = open(os.path.join(D, "nginx.conf"), encoding="utf-8").read()
check("COPY nginx.conf /etc/nginx/nginx.conf" in docker and "nginx" in docker.split("libsystemd0")[1], "nginx installed and configured")
check("listen 12345;" in nginx and "172.30.32.2" in nginx and "deny all" in nginx, "nginx: Ingress port, Supervisor only")
check("127.0.0.1:12346" in nginx and "127.0.0.1:12346" in run, "Alloy behind nginx on 12346")
# Of Alloy only what is used is passed on; a path in proxy_pass sends the normalized request path.
passed = re.findall(r"proxy_pass http://127\.0\.0\.1:12346([^;]*);", nginx)
check(passed == ["/api/v0/web/", "/api/v0/web/graph", "/api/v0/web/debug/", "/-/ready", "/-/healthy", "/metrics"], "nginx: only these paths reach Alloy")
check(nginx.count("limit_except GET { deny all; }") == 3, "nginx: the Alloy API is read only")
for path in ("/api/v0/web/graph", "/api/v0/web/debug/"):
    stream = nginx.split("location %s {\n" % path)[-1].split("\n    }")[0]
    check("proxy_hide_header Content-Type;" in stream and "add_header Content-Type application/octet-stream;" in stream,
          "nginx: Ingress does not compress and hold back the stream " + path)
check("proxy_read_timeout 1h;" in nginx.split("location /api/v0/web/debug/ {\n")[-1].split("\n    }")[0],
      "nginx: a quiet live debugging stream is not cut")
check("proxy_max_temp_file_size 0;" in nginx.split("location /pipeline/api/ {\n")[-1].split("\n    }")[0],
      "nginx: no temporary file for an answer of the backend")
check("location / { return 404; }" in nginx,"nginx: everything else is not proxied")
check("location = / { return 302 pipeline/; }" in nginx, "nginx: the add-on opens on the pipeline page")
check("location /pipeline/ {" in nginx and "default-src 'self'" in nginx and "127.0.0.1:12347" in nginx, "nginx: pipeline page")
page = nginx.split("location = /pipeline/index.html {")[-1].split("}")[0]
index = open(os.path.join(D, "web", "src", "index.html"), encoding="utf-8").read()
check("CSP_NONCE" in index and "sub_filter 'CSP_NONCE' '$request_id';" in page and "sub_filter_once off;" in page
      and "style-src 'self' 'nonce-$request_id'" in page, "nginx: a nonce for the styles of the page")
check("no-store" in page and "etag off;" in page and "if_modified_since off;" in page, "nginx: the page is never stored")
check("unsafe-inline" not in nginx, "nginx: no inline code")
check("client_max_body_size 8m;" in nginx, "nginx: the files of one save fits into a save request")
check("alloy-graph" in run and "done &" in run, "run.sh: the backend restarts alone")
check('alloy-graph expand "$CONFIG_DIR" "$RUN_DIR" ||' in run and "cp " not in run, "run.sh: the running copy is the expansion")
check("COPY run.sh /run.sh" in docker and os.path.exists(os.path.join(D, "run.sh")), "run.sh")
check("alloy run --stability.level=experimental " in run, "run.sh: the WAL of loki.write needs the experimental level")
check('backup_exclude:\n  - "*/alloy/loki.write.*"' in open(os.path.join(D, "config.yaml"), encoding="utf-8").read().replace("\r\n", "\n"),
      "config.yaml: the WAL is not backed up")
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

    # The config folder step of run.sh.
    step = run.split("# BEGIN config folder\n")[1].split("# END config folder")[0]
    for stored, used in (("/homeassistant/alloy", "/config"), ("/homeassistant/alloy/", "/config"),
                         ("/config", "/config"), ("/share/alloy", "/share/alloy")):
        script = 'set -eu\nCONFIG_DIR="%s"\n%secho "$CONFIG_DIR"\n' % (stored, step)
        r = subprocess.run([sh, "-c", script], capture_output=True, text=True)
        check(r.returncode == 0 and r.stdout.strip() == used, "config folder step: %s %s" % (stored, r.stderr))
    # The live debugging step of run.sh.
    step = run.split("# BEGIN live debugging\n")[1].split("# END live debugging")[0]
    for option, own, added in (("true", "", True), ("false", "", False), ("true", "// livedebugging {}\n", True),
                               ("true", "livedebugging {\n  enabled = false\n}\n", False), ("true", "  livedebugging{}\n", False)):
        with tempfile.TemporaryDirectory() as tmp:
            open(os.path.join(tmp, "a.alloy"), "w", newline="\n").write(own)
            script = 'set -eu\nLIVE_DEBUGGING=%s\nRUN_DIR="%s"\n%s' % (option, tmp.replace("\\", "/"), step)
            r = subprocess.run([sh, "-c", script], capture_output=True, text=True)
            generated = os.path.join(tmp, "zz-logging.alloy")
            text = open(generated).read() if os.path.exists(generated) else ""
            check(r.returncode == 0 and ("enabled = true" in text) == added, "live debugging step: %s %r %s" % (option, own, r.stderr))
check(opts["live_debugging"] is True and schema["live_debugging"] == "bool", "live_debugging default")
check(Image.open(os.path.join(D, "icon.png")).size == (128, 128), "icon size")
check(Image.open(os.path.join(D, "logo.png")).size == (250, 100), "logo size")
for f in ("README.md", "DOCS.md"):
    check(os.path.exists(os.path.join(D, f)), f)
if fails:
    print("FAIL:", *fails, sep="\n  ")
    sys.exit(1)
print("OK")
