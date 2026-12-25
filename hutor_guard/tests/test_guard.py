import io, json, sys, tarfile, tempfile, time, os
from pathlib import Path

tmp = Path(tempfile.mkdtemp())
os.environ["GUARD_DATA"] = str(tmp / "data")
os.environ["GUARD_BACKUPS"] = str(tmp / "backups")
(tmp / "data").mkdir()
(tmp / "backups").mkdir()
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import guard as g

logs = []
g.log = lambda task, msg, level="INFO": logs.append(f"[{task}] {msg}")
clock = [1000.0]
g.time.monotonic = lambda: clock[0]
(g.SSH_KEY.with_suffix(".pub")).write_text("ssh-rsa AAAAKEY hutor-guard")

# keenetic watchdog
calls = []
g.keenetic = lambda c: calls.append(c)
g.internet_ok = lambda: False
g.kroks_online = lambda: False
f = g.Failing()
g.keenetic_step(f); clock[0] += 1000; g.keenetic_step(f)
assert not logs and not calls, "must not act while Kroks is offline"
g.kroks_online = lambda: True
g.OPTIONS["keenetic_watchdog"] = "on"
g.keenetic_step(f)
assert calls == ["system reboot"], calls
g.keenetic_step(f); clock[0] += 1000; g.keenetic_step(f)
assert calls == ["system reboot"], "rate limit"

# pi guard
logs.clear()
g.disk_ok = lambda: True
g.ha_ok = lambda: False
d, c, r = g.Failing(), g.Failing(), False
r = g.pi_step(d, c, r); assert not logs
clock[0] += 1801; r = g.pi_step(d, c, r); assert r and "would restart Home Assistant" in logs[-1]
clock[0] += 60; r = g.pi_step(d, c, r); assert len(logs) == 1
clock[0] += 1801; r = g.pi_step(d, c, r); assert "would reboot the host" in logs[-1], logs
g.ha_ok = lambda: True
r = g.pi_step(d, c, r); assert r is False

# modem values
sample = {"modem": {"modem1": {"temperature": "21", "quality": "91", "accesstech": ["lte"],
          "signal": {"4g": {"rsrp": "-87.00", "rsrq": "-7.00", "snr": "26.00"}, "3g": []},
          "mobile": {"operator": {"name": "BY VELCOM"}}}}}
v = g.modem_values(json.dumps(sample))
assert v == {"operator": "BY VELCOM", "tech": "LTE", "temperature": 21.0, "rsrp": -87.0, "rsrq": -7.0,
             "sinr": 26.0, "quality": 91.0}, v
sample["modem"]["modem1"]["signal"] = {"4g": []}
assert g.modem_values(json.dumps(sample))["rsrp"] is None

# backup selection and re-provisioning
def blob(files):
    b = io.BytesIO()
    with tarfile.open(fileobj=b, mode="w:gz") as t:
        for n, data in files.items():
            i = tarfile.TarInfo(n); i.size = len(data); t.addfile(i, io.BytesIO(data))
    return b.getvalue()

status = ["state=online"]
content = {"etc/config/network": b"x", "etc/dropbear/authorized_keys": b"ssh-rsa AAAAKEY hutor-guard\n"}
def fake_ssh(cmd, host=None, factory=False, data=None, timeout=60):
    if factory and "board" in cmd: return json.dumps({"board_name": g.KROKS_BOARD}).encode()
    if "watchdog.status" in cmd: return status[0].encode()
    if "DISTRIB_REVISION" in cmd: return b"r1\n"
    if cmd.startswith("sysupgrade -b"): return blob(content)
    raise AssertionError("unexpected command " + cmd)
g.ssh = fake_ssh
logs.clear()
g.backup_kroks(); assert "good=True" in logs[-1]
logs.clear(); g.backup_kroks(); assert not logs, "unchanged config is not saved twice"
time.sleep(1.1)
status[0] = "state=offline"; content["etc/config/network"] = b"y"
g.backup_kroks(); assert "good=False" in logs[-1]
path, meta = g.restore_candidate()
assert meta["good"] and g.tar_members(path.read_bytes())["etc/config/network"] == b"x"
assert g.heartbeat_flag() == "disarmed"
logs.clear(); g.reprovision(); assert "DRY-RUN: would restore" in logs[-1], logs
logs.clear(); g.reprovision(); assert not logs, "rate limited"
g.OPTIONS["reprovision"] = "on"; assert g.heartbeat_flag() == "armed"

# a real re-provisioning sets factory_enabled from the add-on option, whatever the restored copy says
sent = []
def provision_ssh(cmd, host=None, factory=False, data=None, timeout=60):
    if factory and ("board" in cmd or "DISTRIB_REVISION" in cmd): return fake_ssh(cmd, host, factory, data, timeout)
    sent.append(cmd); return b""
g.ssh = provision_ssh
real_sleep = g.time.sleep
g.time.sleep = lambda s: None
for option, expected in ((True, "factory_enabled=1"), (False, "factory_enabled=0")):
    g.STATE_FILE.write_text("{}"); sent.clear(); g.OPTIONS["router_factory_reset"] = option
    g.reprovision()
    assert any(expected in c and "uci commit hutor-watchdog" in c for c in sent), sent
g.time.sleep = real_sleep
g.ssh = fake_ssh
g.OPTIONS["router_factory_reset"] = False
print("all guard tests passed")

# pruning keeps the newest good backup
g.KEEP_BACKUPS = 2
content["etc/config/network"] = b"z1"; time.sleep(1.1); g.backup_kroks()
content["etc/config/network"] = b"z2"; time.sleep(1.1); g.backup_kroks()
content["etc/config/network"] = b"z3"; time.sleep(1.1); g.backup_kroks()
assert g.restore_candidate() and g.restore_candidate()[1]["good"], "good backup survived pruning"
print("prune test passed")

# the restore command really receives the archive (stubs for the router's tools)
import shutil, subprocess
sh = shutil.which("sh") or r"C:\Program Files\Git\bin\sh.exe"
received = "restore.tar.gz"
stubs = "sysupgrade() { cp \"$2\" \"$2.applied\"; }; sync() { :; }; reboot() { :; }; "
command = stubs + g.RESTORE_COMMAND.replace("/tmp/restore.tar.gz", received)
archive = blob({"etc/config/network": b"x"})
subprocess.run([sh, "-c", command], input=archive, check=True, timeout=30, cwd=tmp)
assert (tmp / (received + ".applied")).read_bytes() == archive
assert subprocess.run([sh, "-c", command], input=b"", capture_output=True, timeout=30, cwd=tmp).returncode != 0, "empty archive"
print("restore command test passed")
