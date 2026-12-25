"""Hutor Guard: keeps the remote site recoverable.

Runs as a local add-on on the Hutor Raspberry Pi:
- modem collector: reads the Kroks modem and publishes it to MQTT discovery, and feeds the router watchdog heartbeat;
- backups: stores the Kroks and Keenetic configs under /share/hutor_guard/backups;
- re-provisioning: restores a factory-reset Kroks from the newest good backup;
- Keenetic watchdog: reboots Keenetic when the Kroks has internet and the LAN behind Keenetic does not;
- Pi guard: reboots the host when the disk stops accepting writes or Home Assistant stays down.

Everything that acts has a mode: off / dry_run / on.
"""

import hashlib
import io
import json
import os
import signal
import socket
import subprocess
import tarfile
import threading
import time
import urllib.request
from pathlib import Path

DATA = Path(os.environ.get("GUARD_DATA", "/data"))
BACKUPS = Path(os.environ.get("GUARD_BACKUPS", "/share/hutor_guard/backups"))
KROKS_FILES = Path(__file__).parent / "kroks"
KROKS_BOARD = "kroks,kndrt31r33"
SSH_KEY = DATA / "ssh_key"
STATE_FILE = DATA / "state.json"
KEEP_BACKUPS = 20
# Only the reboot goes to the background: "a && b &" would background the whole chain, and a background job reads
# /dev/null instead of the archive sent over SSH.
RESTORE_COMMAND = (
    "f=/tmp/restore.tar.gz; cat > $f && tar -tzf $f >/dev/null && sysupgrade -r $f && sync && "
    "{ (sleep 3; reboot) >/dev/null 2>&1 & }"
)
STATE_TOPIC = "hutor_guard/kroks_modem/state"

DEFAULTS = {
    "kroks_host": "192.168.2.1",
    "kroks_factory_host": "192.168.1.1",
    "keenetic_entry_id": "",
    "poll_seconds": 60,
    "backup_hours": 6,
    "reprovision": "dry_run",
    "router_factory_reset": False,
    "keenetic_watchdog": "dry_run",
    "pi_guard": "dry_run",
    "internet_probes": ["1.1.1.1:443", "8.8.8.8:443", "77.88.8.8:443"],
    "unreachable_minutes": 10,
    "keenetic_minutes": 15,
    "disk_reboot_minutes": 5,
    "core_restart_minutes": 30,
    "core_reboot_minutes": 60,
}
OPTIONS = dict(DEFAULTS)

kroks_lock = threading.Lock()
state_lock = threading.Lock()


def log(task, message, level="INFO"):
    print(f"[{task}] {level}: {message}", flush=True)


# --- state -------------------------------------------------------------------

def read_state():
    try:
        return json.loads(STATE_FILE.read_text())
    except (OSError, ValueError):
        return {}


def record_action(name):
    with state_lock:
        state = read_state()
        history = [t for t in state.get(name, []) if abs(time.time() - t) < 86400]
        state[name] = history + [time.time()]
        STATE_FILE.write_text(json.dumps(state))


def allowed(name, min_gap, per_day):
    """Rate limit. abs() because the Pi has no RTC and its clock can jump either way."""
    history = [t for t in read_state().get(name, []) if abs(time.time() - t) < 86400]
    return len(history) < per_day and all(abs(time.time() - t) >= min_gap for t in history)


# --- Home Assistant and Supervisor -------------------------------------------

def api(url, body=None, method=None, timeout=30):
    request = urllib.request.Request(
        "http://supervisor" + url,
        data=None if body is None else json.dumps(body).encode(),
        method=method or ("GET" if body is None else "POST"),
        headers={
            "Authorization": "Bearer " + os.environ.get("SUPERVISOR_TOKEN", ""),
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        text = response.read().decode()
    return json.loads(text) if text else {}


def ha_service(domain, service, data, response=False):
    suffix = "?return_response" if response else ""
    return api(f"/core/api/services/{domain}/{service}{suffix}", data)


def publish(topic, payload, retain=False):
    ha_service("mqtt", "publish", {"topic": topic, "payload": json.dumps(payload), "retain": retain})


def keenetic(command):
    reply = ha_service(
        "keenetic_api",
        "request_api",
        {"entry_id": OPTIONS["keenetic_entry_id"], "method": "POST", "endpoint": "/rci/parse", "data_json": command},
        response=True,
    )
    return reply["service_response"]["response"]


# --- SSH ---------------------------------------------------------------------

def ssh(command, host=None, factory=False, data=None, timeout=60):
    """Run a command on the Kroks. Returns stdout bytes, raises on any failure."""
    args = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10",
            "-o", "ServerAliveInterval=5", "-o", "ServerAliveCountMax=3", "-o", "LogLevel=ERROR"]
    if factory:
        # A factory-reset router accepts root without a password and has a new host key.
        args += ["-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null"]
    else:
        args += ["-i", str(SSH_KEY), "-o", "StrictHostKeyChecking=accept-new",
                 "-o", f"UserKnownHostsFile={DATA / 'known_hosts'}"]
    host = host or OPTIONS["kroks_factory_host" if factory else "kroks_host"]
    result = subprocess.run(args + [f"root@{host}", command], input=data, capture_output=True, timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError(f"ssh {host}: rc={result.returncode} {result.stderr.decode(errors='replace').strip()[:200]}")
    return result.stdout


def ensure_key():
    if not SSH_KEY.exists():
        subprocess.run(["ssh-keygen", "-q", "-t", "rsa", "-b", "3072", "-N", "", "-C", "hutor-guard",
                        "-f", str(SSH_KEY)], check=True)
    log("main", "public key for the router: " + SSH_KEY.with_suffix(".pub").read_text().strip())


# --- modem collector ---------------------------------------------------------

SENSORS = (
    # key, name, extra discovery fields
    ("operator", "Kroks Service", {"icon": "mdi:domain"}),
    ("tech", "Kroks Service Type", {"icon": "mdi:signal-4g"}),
    ("temperature", "Kroks Temperature",
     {"device_class": "temperature", "unit_of_measurement": "°C", "state_class": "measurement"}),
    ("rsrp", "Kroks RSRP",
     {"device_class": "signal_strength", "unit_of_measurement": "dBm", "state_class": "measurement"}),
    ("rsrq", "Kroks RSRQ",
     {"icon": "mdi:signal-cellular-outline", "unit_of_measurement": "dB", "state_class": "measurement"}),
    ("sinr", "Kroks SINR", {"icon": "mdi:radio-tower", "unit_of_measurement": "dB", "state_class": "measurement"}),
    ("quality", "Kroks Signal Strength",
     {"icon": "mdi:signal", "unit_of_measurement": "%", "state_class": "measurement"}),
)


def publish_discovery():
    device = {"identifiers": ["kroks_slm828g"], "name": "Kroks Router Modem",
              "manufacturer": "Kroks", "model": "Meig SLM828G (OpenWrt)"}
    for key, name, extra in SENSORS:
        publish(f"homeassistant/sensor/kroks_slm828g/{key}/config", {
            "name": name,
            "unique_id": f"kroks_modem_{key}",
            "state_topic": STATE_TOPIC,
            "value_template": "{{ value_json.%s }}" % key,
            "expire_after": max(300, OPTIONS["poll_seconds"] * 4),
            "device": device,
            **extra,
        }, retain=True)


def number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def modem_values(device_json):
    modem = json.loads(device_json)["modem"]["modem1"]
    signal = modem.get("signal") or {}
    lte = signal.get("4g") if isinstance(signal.get("4g"), dict) else {}
    operator = (modem.get("mobile") or {}).get("operator") or {}
    tech = modem.get("accesstech") or []
    return {
        "operator": operator.get("name") or None,
        "tech": ", ".join(tech).upper() or None,
        "temperature": number(modem.get("temperature")),
        "rsrp": number(lte.get("rsrp")),
        "rsrq": number(lte.get("rsrq")),
        "sinr": number(lte.get("snr")),
        "quality": number(modem.get("quality")),
    }


def heartbeat_flag():
    return "armed" if OPTIONS["reprovision"] == "on" and restore_candidate() else "disarmed"


def poll_kroks():
    """Heartbeat + modem values + watchdog status in one SSH session."""
    out = ssh(
        f"echo {heartbeat_flag()} > /tmp/hutor-pi-heartbeat; "
        "cat /tmp/hutor-watchdog.status 2>/dev/null; echo ----; ubus call kroks.dev.modem device"
    ).decode()
    status, _, device = out.partition("----\n")
    return status.strip(), device


def collector_loop():
    discovered_at = 0
    unreachable_since = None
    last_status = ""
    while True:
        try:
            try:
                with kroks_lock:
                    status, device = poll_kroks()
            except Exception as error:  # noqa: BLE001
                # Only a router that does not answer over SSH may lead to re-provisioning.
                if unreachable_since is None:
                    unreachable_since = time.monotonic()
                    log("modem", f"router poll failed: {error}", "ERROR")
                elif time.monotonic() - unreachable_since >= OPTIONS["unreachable_minutes"] * 60:
                    reprovision()
                time.sleep(OPTIONS["poll_seconds"])
                continue
            unreachable_since = None
            word = status.split(" ")[0] if status else "state=unknown"
            if word != last_status:
                log("modem", f"router watchdog: {status or 'no status file'}")
                last_status = word
            if time.monotonic() - discovered_at > 3600 or not discovered_at:
                publish_discovery()
                discovered_at = time.monotonic()
                time.sleep(3)
            publish(STATE_TOPIC, modem_values(device))
        except Exception as error:  # noqa: BLE001 - the loop must survive anything
            log("modem", f"failed: {error}", "ERROR")
        time.sleep(OPTIONS["poll_seconds"])


# --- backups -----------------------------------------------------------------

def tar_members(blob):
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        return {m.name: tar.extractfile(m).read() for m in tar.getmembers() if m.isfile()}


def content_hash(members):
    digest = hashlib.sha256()
    for name in sorted(members):
        if name.startswith("etc/hutor-watchdog/"):  # the watchdog's own log and state
            continue
        digest.update(name.encode() + b"\0" + members[name] + b"\0")
    return digest.hexdigest()


def backup_files(prefix, suffix):
    return sorted(BACKUPS.glob(f"{prefix}-*{suffix}"))


def prune(prefix, suffix):
    candidate = restore_candidate()
    for old in backup_files(prefix, suffix)[:-KEEP_BACKUPS]:
        if candidate and old == candidate[0]:  # never drop the only backup that can be restored
            continue
        old.unlink()
        old.with_name(old.name + ".json").unlink(missing_ok=True)


def backup_kroks():
    with kroks_lock:
        status = ssh("cat /tmp/hutor-watchdog.status 2>/dev/null || true").decode()
        revision = ssh(". /etc/openwrt_release; echo $DISTRIB_REVISION").decode().strip()
        blob = ssh("sysupgrade -b -", timeout=120)
    members = tar_members(blob)
    if "etc/config/network" not in members:
        raise RuntimeError("backup has no etc/config/network")
    public_key = SSH_KEY.with_suffix(".pub").read_text().split()[1].encode()
    meta = {
        "hash": content_hash(members),
        "revision": revision,
        # Only a backup of a router that had internet and lets this add-on back in may be restored.
        "good": "state=online" in status and public_key in members.get("etc/dropbear/authorized_keys", b""),
    }
    files = backup_files("kroks", ".tar.gz")
    if files and files[-1].with_name(files[-1].name + ".json").exists():
        previous = json.loads(files[-1].with_name(files[-1].name + ".json").read_text())
        if previous == meta:
            return
    path = BACKUPS / f"kroks-{time.strftime('%Y%m%d-%H%M%S')}.tar.gz"
    path.write_bytes(blob)
    path.with_name(path.name + ".json").write_text(json.dumps(meta))
    log("backup", f"saved {path.name} good={meta['good']}")
    prune("kroks", ".tar.gz")


def backup_keenetic():
    message = keenetic("show running-config")["message"]
    text = "\n".join(message) if isinstance(message, list) else message
    lines = [line for line in text.splitlines() if not line.startswith("! $$$")]
    if len(lines) < 50:
        raise RuntimeError(f"running-config looks incomplete: {len(lines)} lines")
    text = "\n".join(lines) + "\n"
    files = backup_files("keenetic", ".txt")
    if files and files[-1].read_text() == text:
        return
    path = BACKUPS / f"keenetic-{time.strftime('%Y%m%d-%H%M%S')}.txt"
    path.write_text(text)
    log("backup", f"saved {path.name}")
    prune("keenetic", ".txt")


def backup_loop():
    while True:
        failed = False
        for job in (backup_kroks, backup_keenetic):
            try:
                job()
            except Exception as error:  # noqa: BLE001
                log("backup", f"{job.__name__} failed: {error}", "ERROR")
                failed = True
        time.sleep(900 if failed else OPTIONS["backup_hours"] * 3600)


# --- re-provisioning ---------------------------------------------------------

def restore_candidate():
    for path in reversed(backup_files("kroks", ".tar.gz")):
        try:
            meta = json.loads(path.with_name(path.name + ".json").read_text())
        except (OSError, ValueError):
            continue
        if meta.get("good"):
            return path, meta
    return None


def install_watchdog():
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w") as tar:
        for path in KROKS_FILES.iterdir():
            tar.add(path, arcname=path.name)
    ssh("mkdir -p /tmp/hw-install && tar -C /tmp/hw-install -xf - && sh /tmp/hw-install/install.sh",
        data=buffer.getvalue(), timeout=120)


def reprovision():
    mode = OPTIONS["reprovision"]
    if mode == "off":
        return
    try:
        board = json.loads(ssh("ubus call system board", factory=True))
    except RuntimeError:
        return
    if board.get("board_name") != KROKS_BOARD:
        return
    candidate = restore_candidate()
    if not candidate:
        log("reprovision", "found a factory-default router but there is no good backup", "WARNING")
        return
    path, meta = candidate
    revision = ssh(". /etc/openwrt_release; echo $DISTRIB_REVISION", factory=True).decode().strip()
    if revision != meta["revision"]:
        log("reprovision", f"firmware differs (router {revision}, backup {meta['revision']}): restore by hand", "WARNING")
        return
    if not allowed("reprovision", 1800, 2):
        return
    record_action("reprovision")
    if mode != "on":
        log("reprovision", f"DRY-RUN: would restore {path.name} to the factory-default router", "WARNING")
        return

    log("reprovision", f"restoring {path.name}", "WARNING")
    ssh(RESTORE_COMMAND, factory=True, data=path.read_bytes(), timeout=120)
    deadline = time.monotonic() + 420
    time.sleep(90)
    while True:
        try:
            ssh("true")
            break
        except Exception:  # noqa: BLE001
            if time.monotonic() > deadline:
                raise
            time.sleep(15)
    install_watchdog()
    # The restored copy may predate a change of factory_enabled, so the add-on option decides it, not the copy.
    # Also remember the factory reset on the router, so its watchdog does not repeat it within a day.
    factory = 1 if OPTIONS["router_factory_reset"] else 0
    ssh(f"uci set hutor-watchdog.main.factory_enabled={factory} && uci commit hutor-watchdog && "
        "mkdir -p /etc/hutor-watchdog; printf 'REBOOTS=0\\nLAST_RESTORE=0\\nLAST_FACTORY=%s\\n' $(date +%s) "
        "> /etc/hutor-watchdog/state; /etc/init.d/hutor-watchdog restart")
    log("reprovision", "router restored and watchdog installed")


# --- Keenetic watchdog -------------------------------------------------------

def internet_ok():
    for probe in OPTIONS["internet_probes"]:
        host, _, port = probe.rpartition(":")
        address = (host, int(port))
        try:
            with socket.create_connection(address, timeout=5):
                return True
        except OSError:
            pass
    return False


def kroks_online():
    try:
        with kroks_lock:
            return "state=online" in ssh("cat /tmp/hutor-watchdog.status").decode()
    except Exception:  # noqa: BLE001
        return False


class Failing:
    """Seconds a check has been failing in a row (0 while it passes)."""

    def __init__(self):
        self.since = None

    def update(self, ok):
        now = time.monotonic()
        if ok:
            self.since = None
            return 0
        if self.since is None:
            self.since = now
        return now - self.since


def keenetic_step(failing):
    mode = OPTIONS["keenetic_watchdog"]
    seconds = failing.update(internet_ok())
    if mode == "off" or seconds < OPTIONS["keenetic_minutes"] * 60:
        return
    # Never act while the Kroks has no internet or cannot be asked.
    if not kroks_online() or not allowed("keenetic_reboot", 6 * 3600, 3):
        return
    record_action("keenetic_reboot")
    failing.since = None
    reason = f"the Kroks is online but there has been no internet here for {seconds:.0f}s"
    if mode != "on":
        log("keenetic", f"DRY-RUN: would reboot Keenetic: {reason}", "WARNING")
        return
    log("keenetic", f"rebooting Keenetic: {reason}", "WARNING")
    keenetic("system reboot")


def keenetic_loop():
    failing = Failing()
    while True:
        try:
            keenetic_step(failing)
        except Exception as error:  # noqa: BLE001
            log("keenetic", f"check failed: {error}", "ERROR")
        time.sleep(60)


# --- Pi guard ----------------------------------------------------------------

HOST_PROC = Path("/tmp/hostproc")


def sysrq_ready():
    """/proc/sysrq-trigger is read-only in a container; a proc mount of our own is not (needs SYS_ADMIN).
    Mounted at start, so nothing has to be executed once the disk is broken."""
    try:
        if not (HOST_PROC / "sysrq-trigger").exists():
            HOST_PROC.mkdir(exist_ok=True)
            subprocess.run(["mount", "-t", "proc", "proc", str(HOST_PROC)], check=True, capture_output=True)
        return os.access(HOST_PROC / "sysrq-trigger", os.W_OK)
    except (OSError, subprocess.CalledProcessError) as error:
        log("pi", f"sysrq is not available: {error}", "ERROR")
        return False


def sysrq(command):
    with open(HOST_PROC / "sysrq-trigger", "w") as handle:
        handle.write(command)


def disk_ok(timeout=60):
    if Path("/tmp/simulate_disk_failure").exists():  # live test of the guard
        return False
    result = []

    def probe():
        try:
            with open(DATA / ".probe", "wb") as handle:
                handle.write(os.urandom(4096))
                handle.flush()
                os.fsync(handle.fileno())
            result.append(True)
        except OSError as error:
            log("pi", f"disk write failed: {error}", "ERROR")

    thread = threading.Thread(target=probe, daemon=True)
    thread.start()
    thread.join(timeout)
    return bool(result)


def ha_ok():
    try:
        api("/core/api/", timeout=20)
        return True
    except Exception:  # noqa: BLE001
        return False


def reboot_host(reason, disk_broken):
    if not disk_broken:
        if not allowed("host_reboot", 6 * 3600, 3):
            return
        record_action("host_reboot")
    if OPTIONS["pi_guard"] != "on":
        log("pi", f"DRY-RUN: would reboot the host: {reason}", "WARNING")
        return
    log("pi", f"rebooting the host: {reason}", "WARNING")
    try:
        api("/host/reboot", {}, timeout=60)
    except Exception as error:  # noqa: BLE001
        log("pi", f"supervisor reboot failed: {error}", "ERROR")
    time.sleep(180)
    log("pi", "still running, using sysrq", "WARNING")
    sysrq("s")  # emergency sync, does not block
    time.sleep(5)
    sysrq("b")


def pi_step(disk, core, core_restarted):
    if OPTIONS["pi_guard"] == "off":
        return core_restarted
    disk_seconds = disk.update(disk_ok())
    core_seconds = core.update(ha_ok())
    if disk_seconds >= OPTIONS["disk_reboot_minutes"] * 60:
        reboot_host(f"no disk writes for {disk_seconds:.0f}s", disk_broken=True)
        disk.since = None
    elif core_seconds >= OPTIONS["core_reboot_minutes"] * 60:
        reboot_host(f"Home Assistant down for {core_seconds:.0f}s", disk_broken=False)
        core.since = None
    elif core_seconds >= OPTIONS["core_restart_minutes"] * 60 and not core_restarted:
        if OPTIONS["pi_guard"] == "on":
            log("pi", f"Home Assistant down for {core_seconds:.0f}s, restarting it", "WARNING")
            try:
                api("/core/restart", {}, timeout=600)
            except Exception as error:  # noqa: BLE001
                log("pi", f"restart failed: {error}", "ERROR")
        else:
            log("pi", f"DRY-RUN: would restart Home Assistant (down for {core_seconds:.0f}s)", "WARNING")
        return True
    return core_restarted and core_seconds > 0


def pi_loop():
    log("pi", f"sysrq writable: {sysrq_ready()}")
    disk, core, core_restarted = Failing(), Failing(), False
    while True:
        try:
            core_restarted = pi_step(disk, core, core_restarted)
        except Exception as error:  # noqa: BLE001
            log("pi", f"check failed: {error}", "ERROR")
        time.sleep(60)


# --- main --------------------------------------------------------------------

def raise_exit():
    raise SystemExit(0)


def main():
    options_file = DATA / "options.json"
    if options_file.exists():
        OPTIONS.update(json.loads(options_file.read_text()))
    BACKUPS.mkdir(parents=True, exist_ok=True)
    ensure_key()
    log("main", "modes: reprovision={reprovision} keenetic_watchdog={keenetic_watchdog} pi_guard={pi_guard}"
        .format(**OPTIONS))
    # Exit 0 on a stop: with the default SIGTERM action the Supervisor sees exit 143 and warns / sets state "error".
    signal.signal(signal.SIGTERM, lambda *_: raise_exit())
    threads = [threading.Thread(target=target, daemon=True, name=target.__name__)
               for target in (collector_loop, backup_loop, keenetic_loop, pi_loop)]
    for thread in threads:
        thread.start()
    while all(thread.is_alive() for thread in threads):
        time.sleep(30)
    raise SystemExit("a worker thread died")


if __name__ == "__main__":
    main()
