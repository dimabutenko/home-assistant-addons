"""Tests of the fail-closed guard (prestart.py) and of the restart loop (run.sh). Run: python tests/test_prestart.py

Uses only synthetic network settings. Needs PyYAML; the run.sh test needs a POSIX sh and is skipped without one.
"""
import copy
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import prestart as p  # noqa: E402
import yaml  # noqa: E402

KEY = list(range(1, 17))
EXT = list(range(40, 48))
CFG = {
    "version": 5,
    "mqtt": {"base_topic": "zigbee2mqtt", "server": "mqtt://hutor-broker:1883", "user": "old", "password": "oldpw", "version": 5},
    "serial": {"port": "tcp://10.0.0.5:7638", "adapter": "zstack", "baudrate": 115200},
    "advanced": {"log_level": "info", "channel": 11, "network_key": KEY, "pan_id": 6754, "ext_pan_id": EXT},
    "frontend": {"enabled": True, "port": 8099},
    "homeassistant": {"enabled": True},
    "devices": {"0xa4c13836922597f4": {"friendly_name": "Outside Temperature"}},
}
BACKUP = {
    "network_key": {"key": bytes(KEY).hex(), "sequence_number": 0, "frame_counter": 1},
    "extended_pan_id": bytes(EXT).hex(),
    "pan_id": "%04x" % 6754,
    "channel": 11,
}
OPTS = {"confirm_hutor_server_offline": True, "base_topic": "zigbee2mqtt_hutor", "frontend_port": 8100,
        "log_level": "warning", "mqtt_server": "mqtt://core-mosquitto:1883", "mqtt_user": "u", "mqtt_password": "pw"}


def make_data(cfg=CFG, backup=BACKUP, files=("configuration.yaml", "coordinator_backup.json", "database.db")):
    d = Path(tempfile.mkdtemp())
    if "configuration.yaml" in files:
        (d / "configuration.yaml").write_text(yaml.safe_dump(cfg, sort_keys=False), encoding="utf-8")
    if "coordinator_backup.json" in files:
        (d / "coordinator_backup.json").write_text(json.dumps(backup), encoding="utf-8")
    if "database.db" in files:
        (d / "database.db").write_text('{"id":1}\n', encoding="utf-8")
    return d


def refused(data, opts=OPTS, fetch=None, contains=""):
    try:
        p.run(data, opts, "t", fetch or (lambda: {}))
    except p.Refused as e:
        assert contains in str(e), (contains, str(e))
        return
    raise AssertionError("expected a refusal containing: " + contains)


def mod(**path_values):
    c = copy.deepcopy(CFG)
    for path, v in path_values.items():
        a, b = path.split("__")
        c[a][b] = v
    return c


# Missing files
for missing in ("configuration.yaml", "coordinator_backup.json", "database.db"):
    refused(make_data(files=tuple(f for f in ("configuration.yaml", "coordinator_backup.json", "database.db") if f != missing)),
            contains=missing)
d = make_data()
(d / "database.db").write_text("")
refused(d, contains="database.db")

# Network settings
refused(make_data(mod(advanced__network_key="GENERATE")), contains="network_key")
refused(make_data(mod(advanced__network_key=KEY[:15])), contains="network_key")
refused(make_data(mod(advanced__pan_id="GENERATE")), contains="pan_id")
refused(make_data(mod(advanced__ext_pan_id="GENERATE")), contains="ext_pan_id")
c = copy.deepcopy(CFG); del c["advanced"]["network_key"]
refused(make_data(c), contains="network_key")
refused(make_data(mod(serial__port="/dev/ttyUSB0")), contains="tcp://")
refused(make_data(mod(serial__port="tcp://:7638")), contains="tcp://")
refused(make_data(mod(serial__adapter="auto")), contains="adapter")

# Mismatch with coordinator_backup.json
for field, value in (("channel", 15), ("pan_id", "1234"), ("extended_pan_id", "00" * 8)):
    b = copy.deepcopy(BACKUP); b[field] = value
    refused(make_data(backup=b), contains="does not match")
b = copy.deepcopy(BACKUP); b["network_key"]["key"] = "00" * 16
refused(make_data(backup=b), contains="network_key")
b = copy.deepcopy(BACKUP); del b["channel"]
refused(make_data(backup=b), contains="lacks")
d = make_data(); (d / "coordinator_backup.json").write_text("{not json")
refused(d, contains="not valid JSON")

# Options
refused(make_data(), dict(OPTS, base_topic="zigbee2mqtt"), contains="base_topic")
refused(make_data(), dict(OPTS, base_topic=""), contains="base_topic")
refused(make_data(), dict(OPTS, confirm_hutor_server_offline=False), contains="stopped")
refused(make_data(), dict(OPTS, mqtt_server="", mqtt_user=""), contains="no MQTT broker")  # fetch returns {} -> KeyError
refused(make_data(), dict(OPTS, mqtt_server="broker"), contains="mqtt://")

# A refused start must leave the data untouched (no backup folder, no patched file)
d = make_data(mod(advanced__network_key="GENERATE"))
before = (d / "configuration.yaml").read_text()
refused(d)
assert (d / "configuration.yaml").read_text() == before and not (d / "backups").exists()

# Happy path: patched keys, secrets from options, backup once, idempotent, network untouched
d = make_data()
res = p.run(d, OPTS, "1.0")
assert res["patched"] and res["backup"] and (res["backup"] / "database.db").is_file()
assert (res["backup"] / "configuration.yaml").read_text() == yaml.safe_dump(CFG, sort_keys=False), "backup is the original"
new = yaml.safe_load((d / "configuration.yaml").read_text())
assert new["mqtt"] == {"base_topic": "zigbee2mqtt_hutor", "server": "mqtt://core-mosquitto:1883", "user": "u",
                       "password": "pw", "version": 5, "client_id": "zigbee2mqtt_hutor"}, new["mqtt"]
assert new["frontend"] == {"enabled": True, "port": 8100} and new["advanced"]["log_level"] == "warning"
assert new["advanced"]["network_key"] == KEY and new["advanced"]["pan_id"] == 6754 and new["advanced"]["ext_pan_id"] == EXT
assert new["serial"] == CFG["serial"] and new["devices"] == CFG["devices"] and new["homeassistant"] == CFG["homeassistant"]
text = (d / "configuration.yaml").read_text()
res2 = p.run(d, OPTS, "1.0")
assert not res2["patched"] and res2["backup"] is None and (d / "configuration.yaml").read_text() == text
assert len(list((d / "backups").iterdir())) == 2  # one folder + one marker
res3 = p.run(d, OPTS, "1.1")  # new add-on version -> new backup, of the patched file
assert res3["backup"] and res3["backup"] != res["backup"]

# MQTT from the Supervisor service when the options are empty; no user -> credentials removed
d = make_data()
svc = {"host": "core-mosquitto", "port": 1883, "ssl": False, "username": "svc", "password": "svcpw"}
p.run(d, dict(OPTS, mqtt_server="", mqtt_user="", mqtt_password=""), "1.0", lambda: svc)
m = yaml.safe_load((d / "configuration.yaml").read_text())["mqtt"]
assert m["server"] == "mqtt://core-mosquitto:1883" and m["user"] == "svc" and m["password"] == "svcpw"
d = make_data()
p.run(d, dict(OPTS, mqtt_user="", mqtt_password=""), "1.0")
m = yaml.safe_load((d / "configuration.yaml").read_text())["mqtt"]
assert "user" not in m and "password" not in m

# main(): exit codes and no secret in the output
d = make_data(mod(advanced__network_key="GENERATE"))
(d / "options.json").write_text(json.dumps(OPTS))
env = dict(os.environ, Z2M_HUTOR_DATA=str(d), ADDON_VERSION="t")
r = subprocess.run([sys.executable, "-I", str(ROOT / "prestart.py")], env=env, capture_output=True, text=True)
assert r.returncode == p.EXIT_REFUSED and "REFUSED TO START" in r.stdout and "pw" not in r.stdout.replace("REFUSED", ""), r.stdout
d = make_data()
(d / "options.json").write_text(json.dumps(OPTS))
env = dict(os.environ, Z2M_HUTOR_DATA=str(d), ADDON_VERSION="t")
r = subprocess.run([sys.executable, "-I", str(ROOT / "prestart.py")], env=env, capture_output=True, text=True)
assert r.returncode == 0 and "[guard] INFO: OK" in r.stdout and "pw" not in r.stdout, r.stdout
print("guard tests passed")

# restore_bundle
import base64  # noqa: E402
import io  # noqa: E402
import tarfile  # noqa: E402
sys.path.insert(0, str(ROOT / "tools"))
import make_restore_bundle as mk  # noqa: E402


def tar_b64(members):
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as t:
        for name, content in members:
            if isinstance(content, tarfile.TarInfo):
                content.name = name
                t.addfile(content)
                continue
            ti = tarfile.TarInfo(name)
            ti.size = len(content)
            t.addfile(ti, io.BytesIO(content))
    return base64.b64encode(buf.getvalue()).decode()


src = make_data()
bundle_file = src / "bundle.txt"
mk.main(["x", str(src), str(bundle_file)])
good = bundle_file.read_text()
empty = Path(tempfile.mkdtemp())

res = p.run(empty, dict(OPTS, restore_bundle=good), "1.0")
assert any("restored" in n and "CLEAR" in n for n in res["notes"]) and good not in "".join(res["notes"])
assert (empty / "database.db").read_text() == '{"id":1}\n' and (empty / "coordinator_backup.json").is_file()
if os.name == "posix":
    assert oct((empty / "configuration.yaml").stat().st_mode & 0o777) == "0o600"
assert yaml.safe_load((empty / "configuration.yaml").read_text())["mqtt"]["base_topic"] == "zigbee2mqtt_hutor"

for bad_name in ("../configuration.yaml", "/etc/passwd", "sub/database.db", "other.txt"):
    t = Path(tempfile.mkdtemp())
    members = [("configuration.yaml", b"a"), ("coordinator_backup.json", b"{}"), ("database.db", b"x"), (bad_name, b"x")]
    refused(t, dict(OPTS, restore_bundle=tar_b64(members)), contains="only these plain files")
    assert not any(t.iterdir()), "nothing may be written on a rejected bundle"
link = tarfile.TarInfo()
link.type = tarfile.SYMTYPE
link.linkname = "/etc/passwd"
refused(Path(tempfile.mkdtemp()), dict(OPTS, restore_bundle=tar_b64([("database.db", link)])), contains="plain files")
refused(Path(tempfile.mkdtemp()), dict(OPTS, restore_bundle=tar_b64([("configuration.yaml", b"a")])), contains="lacks")
refused(Path(tempfile.mkdtemp()), dict(OPTS, restore_bundle="not base64!"), contains="valid base64")
big = tar_b64([("configuration.yaml", b"a"), ("coordinator_backup.json", b"{}"), ("database.db", b"\0" * (3 * 1024 * 1024))])
t = Path(tempfile.mkdtemp())
refused(t, dict(OPTS, restore_bundle=big), contains="too large")
assert not any(t.iterdir())

# an existing configuration.yaml is never overwritten: the bundle is ignored with one note
d = make_data()
before_db = (d / "database.db").read_bytes()
other = make_data(mod(advanced__channel=20))
mk.main(["x", str(other), str(other / "b.txt")])
res = p.run(d, dict(OPTS, restore_bundle=(other / "b.txt").read_text()), "1.0")
assert len(res["notes"]) == 1 and "ignored" in res["notes"][0]
assert yaml.safe_load((d / "configuration.yaml").read_text())["advanced"]["channel"] == 11
assert (d / "database.db").read_bytes() == before_db
print("restore_bundle tests passed")

# config.yaml: options satisfy the schema keys, version equals the changelog top entry
cfgy = yaml.safe_load((ROOT / "config.yaml").read_text())
assert set(cfgy["options"]) == set(cfgy["schema"]), "options/schema keys differ"
assert cfgy["slug"] == "zigbee2mqtt_hutor" and cfgy["boot"] == "manual"
assert cfgy["options"]["base_topic"] != "zigbee2mqtt" and cfgy["options"]["confirm_hutor_server_offline"] is False
assert str(cfgy["options"]["mqtt_password"]) == "" and f"## {cfgy['version']}\n" in (ROOT / "CHANGELOG.md").read_text()
assert f"{cfgy['options']['frontend_port']}/tcp" in cfgy["ports"]
print("config tests passed")

# run.sh: refused guard -> exit code, Z2M never started; crashing Z2M -> restarts with a growing delay; TERM -> clean stop
sh = shutil.which("sh")
if sh:
    t = Path(tempfile.mkdtemp())
    (t / "app").mkdir()
    (t / "app" / "index.js").write_text("")
    fakebin = t / "bin"
    fakebin.mkdir()
    (fakebin / "node").write_text(f'#!/bin/sh\necho started >> "{t.as_posix()}/starts"\nexit 3\n')
    (fakebin / "python3").write_text(f'#!/bin/sh\nexit ${{GUARD_RC:-0}}\n')
    script = (ROOT / "run.sh").read_text().replace("\r", "")
    script = (script.replace("/app", (t / "app").as_posix()).replace("sleep 60", "sleep 1")
              .replace("DELAY_MIN=10", "DELAY_MIN=1").replace("DELAY_MAX=300", "DELAY_MAX=2"))
    (t / "run.sh").write_bytes(script.encode())
    for f in ("node", "python3"):
        (fakebin / f).chmod(0o755)
    env = dict(os.environ, PATH=f"{fakebin.as_posix()}:{os.environ['PATH']}")
    r = subprocess.run([sh, str(t / "run.sh")], env=dict(env, GUARD_RC="78"), capture_output=True, text=True, timeout=30)
    assert r.returncode == 78 and not (t / "starts").exists(), (r.returncode, r.stdout)
    wrapper = f'sh "{(t / "run.sh").as_posix()}" & p=$!; sleep 7; kill -TERM $p; wait $p; echo "exit=$?"'
    r = subprocess.run([sh, "-c", wrapper], env=env, capture_output=True, text=True, timeout=40)
    out = r.stdout
    starts = (t / "starts").read_text().count("started")
    assert 2 <= starts <= 6, f"expected a few restarts with backoff, got {starts}\n{out}"
    assert "restarting in 1s" in out and "restarting in 2s" in out and "[run] INFO: stopped" in out and "exit=0" in out, out
    print(f"run.sh tests passed ({starts} starts in 7 s)")
else:
    print("run.sh tests skipped: no sh")
