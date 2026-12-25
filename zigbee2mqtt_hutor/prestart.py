"""Fail-closed pre-start guard of the Zigbee2MQTT Hutor add-on.

Zigbee2MQTT started with network settings that differ from the ones the devices know can re-form the Zigbee
network and force a re-pairing of every device. So this script never creates or repairs anything about the
network: it either confirms that /data holds a consistent restored setup, or it exits with an error.

Allowed changes to configuration.yaml: only the keys that must differ from the Hutor server (MQTT connection,
base topic, client id, frontend port, log level). Secrets are never printed.
"""
import base64
import binascii
import io
import json
import os
import shutil
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

import yaml

EXIT_REFUSED = 78
REQUIRED_FILES = ("configuration.yaml", "coordinator_backup.json", "database.db")
OPTIONAL_BACKUP_FILES = ("state.json", "devices.yaml", "groups.yaml")
STOCK_BASE_TOPIC = "zigbee2mqtt"
BUNDLE_FILES = REQUIRED_FILES + ("state.json",)
BUNDLE_MAX_TOTAL = 2 * 1024 * 1024
BUNDLE_MAX_B64 = 4 * 1024 * 1024


class Refused(Exception):
    """A condition under which Zigbee2MQTT must not be started."""


def _bytes_list(value, length, name):
    if not isinstance(value, list) or len(value) != length or not all(
        isinstance(b, int) and not isinstance(b, bool) and 0 <= b <= 255 for b in value
    ):
        raise Refused(f"{name} must be a list of {length} byte values (found {type(value).__name__}; "
                      f"'GENERATE' is not allowed: it would create a new network)")
    return value


def _pan_id(value):
    if isinstance(value, bool):
        raise Refused("advanced.pan_id must be a number, not GENERATE")
    if isinstance(value, str):
        try:
            value = int(value, 0)
        except ValueError:
            raise Refused("advanced.pan_id must be a number, not GENERATE") from None
    if not isinstance(value, int) or not 1 <= value <= 0xFFFE:
        raise Refused("advanced.pan_id must be a number between 1 and 65534 (GENERATE is not allowed)")
    return value


def check_files(data):
    missing = [f for f in REQUIRED_FILES if not (data / f).is_file() or (data / f).stat().st_size == 0]
    if missing:
        raise Refused(f"missing or empty in {data}: {', '.join(missing)}. Restore the Hutor data first "
                      "(see README); this add-on never creates a network by itself")


def load_yaml(path):
    try:
        cfg = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as e:
        raise Refused(f"cannot read {path.name}: {type(e).__name__}") from None
    if not isinstance(cfg, dict):
        raise Refused(f"{path.name} is not a YAML mapping")
    return cfg


def check_config(cfg):
    """Validate the network part of configuration.yaml. Returns the normalized network settings."""
    serial = cfg.get("serial")
    if not isinstance(serial, dict):
        raise Refused("serial section is missing")
    port = serial.get("port")
    if not isinstance(port, str) or not port.startswith("tcp://") or ":" not in port[6:] or not port[6:].split(":")[0]:
        raise Refused("serial.port must be a network coordinator URL like tcp://HOST:PORT "
                      "(a local serial port or auto-detection is not allowed here)")
    adapter = serial.get("adapter")
    if not isinstance(adapter, str) or not adapter or adapter == "auto":
        raise Refused("serial.adapter must be set explicitly (for example zstack), not auto")
    adv = cfg.get("advanced")
    if not isinstance(adv, dict):
        raise Refused("advanced section is missing")
    key = _bytes_list(adv.get("network_key"), 16, "advanced.network_key")
    ext = _bytes_list(adv.get("ext_pan_id"), 8, "advanced.ext_pan_id")
    pan = _pan_id(adv.get("pan_id"))
    channel = adv.get("channel")
    if isinstance(channel, bool) or not isinstance(channel, int) or not 11 <= channel <= 26:
        raise Refused("advanced.channel must be a number between 11 and 26")
    return {"network_key": bytes(key).hex(), "ext_pan_id": bytes(ext).hex(), "pan_id": pan, "channel": channel}


def check_against_backup(net, backup):
    """configuration.yaml must describe exactly the network stored in coordinator_backup.json."""
    try:
        b = {
            "network_key": str(backup["network_key"]["key"]).lower(),
            "ext_pan_id": str(backup["extended_pan_id"]).lower(),
            "pan_id": int(str(backup["pan_id"]), 16),
            "channel": int(backup["channel"]),
        }
    except (KeyError, TypeError, ValueError):
        raise Refused("coordinator_backup.json lacks network_key.key, extended_pan_id, pan_id or channel") from None
    bad = [k for k in ("channel", "pan_id", "ext_pan_id", "network_key") if net[k] != b[k]]
    if bad:
        raise Refused("configuration.yaml does not match coordinator_backup.json in: " + ", ".join(bad)
                      + ". Starting would re-form the network. Fix the restore, do not start")


def check_options(opts):
    topic = str(opts.get("base_topic") or "").strip()
    if not topic or topic == STOCK_BASE_TOPIC or any(c in topic for c in "#+ ") or topic.startswith("/"):
        raise Refused(f"option base_topic must be a non-empty topic different from '{STOCK_BASE_TOPIC}' "
                      "(the stock instance uses it), without spaces, # or +")
    port = opts.get("frontend_port")
    if isinstance(port, bool) or not isinstance(port, int) or not 1024 <= port <= 65535:
        raise Refused("option frontend_port must be a number between 1024 and 65535")
    if opts.get("confirm_hutor_server_offline") is not True:
        raise Refused("the real Hutor Zigbee2MQTT must be stopped first (the coordinator accepts one client). "
                      "Set the option confirm_hutor_server_offline to true when it is")


def read_bundle(b64):
    """Decode and validate a restore bundle (base64 tar.gz) in memory. Returns {file name: bytes}."""
    if len(b64) > BUNDLE_MAX_B64:
        raise Refused("restore_bundle is too large")
    try:
        raw = base64.b64decode("".join(b64.split()), validate=True)
        tar = tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz")
    except (binascii.Error, ValueError, tarfile.TarError, OSError, EOFError):
        raise Refused("restore_bundle is not a valid base64 tar.gz") from None
    files, total = {}, 0
    try:
        for m in tar:
            if m.name not in BUNDLE_FILES or not m.isreg() or m.name in files:
                raise Refused("restore_bundle must contain only these plain files, once each: " + ", ".join(BUNDLE_FILES)
                              + " (no paths, links or devices)")
            total += m.size
            if total > BUNDLE_MAX_TOTAL:
                raise Refused("restore_bundle is too large (more than 2 MB unpacked)")
            files[m.name] = tar.extractfile(m).read()
    except (tarfile.TarError, OSError, EOFError):
        raise Refused("restore_bundle is not a valid base64 tar.gz") from None
    missing = [f for f in REQUIRED_FILES if not files.get(f)]
    if missing:
        raise Refused("restore_bundle lacks: " + ", ".join(missing))
    return files


def restore_from_bundle(data, opts):
    """First-time restore from the restore_bundle option. Never overwrites an existing configuration.yaml.
    Returns a log line or None."""
    bundle = str(opts.get("restore_bundle") or "").strip()
    if not bundle:
        return None
    if (data / "configuration.yaml").exists():
        return "restore_bundle ignored: /data/configuration.yaml already exists (clear the restore_bundle option)"
    files = read_bundle(bundle)
    clash = [f for f in files if (data / f).exists()]
    if clash:
        raise Refused("restore_bundle not applied: already in /data without a configuration.yaml: " + ", ".join(clash))
    data.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        fd = os.open(data / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(content)
    return ("restored " + ", ".join(sorted(files)) + " from the restore_bundle option; "
            "CLEAR the restore_bundle option now, it holds the network key")


def fetch_supervisor_mqtt():
    token = os.environ.get("SUPERVISOR_TOKEN", "")
    req = urllib.request.Request("http://supervisor/services/mqtt", headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r)["data"]


def resolve_mqtt(opts, fetch=fetch_supervisor_mqtt):
    """MQTT connection from the options, else from the Supervisor MQTT service. Never from the restored file."""
    server = str(opts.get("mqtt_server") or "").strip()
    if server:
        if "://" not in server:
            raise Refused("option mqtt_server must look like mqtt://host:1883")
        return {"server": server, "user": opts.get("mqtt_user") or "", "password": opts.get("mqtt_password") or ""}
    try:
        d = fetch()
        scheme = "mqtts" if d.get("ssl") else "mqtt"
        return {"server": f"{scheme}://{d['host']}:{d['port']}", "user": d.get("username") or "",
                "password": d.get("password") or ""}
    except Exception as e:  # noqa: BLE001 - any failure means no broker is known
        raise Refused("no MQTT broker: set mqtt_server in the options or install an MQTT broker add-on "
                      f"({type(e).__name__} from the Supervisor MQTT service). The broker of the restored "
                      "file is never reused") from None


def backup_once(data, version, now=None):
    """Copy the critical files once before the first start of each add-on version. Returns the folder or None."""
    root = data / "backups"
    marker = root / f".done-{version}"
    if marker.exists():
        return None
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime(now))
    dest = root / f"{stamp}-v{version}"
    dest.mkdir(parents=True, exist_ok=True)
    for name in REQUIRED_FILES + OPTIONAL_BACKUP_FILES:
        if (data / name).is_file():
            shutil.copy2(data / name, dest / name)
    for name in REQUIRED_FILES:
        if not (dest / name).is_file() or (dest / name).stat().st_size != (data / name).stat().st_size:
            raise Refused(f"backup of {name} failed")
    marker.write_text(stamp + "\n", encoding="utf-8")
    return dest


def patch_config(path, cfg, opts, mqtt):
    """Set only the keys that must differ from the Hutor server. Returns True if the file was rewritten."""
    want = {
        ("mqtt", "server"): mqtt["server"],
        ("mqtt", "base_topic"): opts["base_topic"],
        ("mqtt", "client_id"): "zigbee2mqtt_hutor",
        ("frontend", "enabled"): True,
        ("frontend", "port"): opts["frontend_port"],
        ("advanced", "log_level"): opts.get("log_level", "info"),
    }
    drop = []
    if mqtt["user"]:
        want[("mqtt", "user")] = mqtt["user"]
        want[("mqtt", "password")] = mqtt["password"]
    else:
        drop = [("mqtt", "user"), ("mqtt", "password")]
    changed = False
    for (section, key), value in want.items():
        if not isinstance(cfg.get(section), dict):
            cfg[section] = {}
        if cfg[section].get(key) != value:
            cfg[section][key] = value
            changed = True
    for section, key in drop:
        if isinstance(cfg.get(section), dict) and key in cfg[section]:
            del cfg[section][key]
            changed = True
    if changed:
        tmp = path.with_name(path.name + ".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            yaml.safe_dump(cfg, f, sort_keys=False, default_flow_style=False, allow_unicode=True)
        os.replace(tmp, path)
    return changed


def run(data, opts, version, fetch=fetch_supervisor_mqtt):
    check_options(opts)
    notes = []
    note = restore_from_bundle(data, opts)
    if note:
        notes.append(note)
    check_files(data)
    cfg_path = data / "configuration.yaml"
    cfg = load_yaml(cfg_path)
    net = check_config(cfg)
    try:
        backup = json.loads((data / "coordinator_backup.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise Refused("coordinator_backup.json is not valid JSON") from None
    check_against_backup(net, backup)
    mqtt = resolve_mqtt(opts, fetch)
    dest = backup_once(data, version)
    changed = patch_config(cfg_path, cfg, opts, mqtt)
    # The patch must not have touched the network settings.
    check_against_backup(check_config(load_yaml(cfg_path)), backup)
    return {"backup": dest, "patched": changed, "notes": notes, "network": f"channel {net['channel']}, pan_id {net['pan_id']}"}


def main():
    data = Path(os.environ.get("Z2M_HUTOR_DATA", "/data"))
    opts_path = Path(os.environ.get("Z2M_HUTOR_OPTIONS", str(data / "options.json")))
    version = os.environ.get("ADDON_VERSION", "dev")
    try:
        opts = json.loads(opts_path.read_text(encoding="utf-8"))
        res = run(data, opts, version)
    except Refused as e:
        print(f"[guard] ERROR: REFUSED TO START: {e}", flush=True)
        return EXIT_REFUSED
    except (OSError, ValueError) as e:
        print(f"[guard] ERROR: REFUSED TO START: cannot read options ({type(e).__name__})", flush=True)
        return EXIT_REFUSED
    for note in res["notes"]:
        print(f"[guard] INFO: {note}", flush=True)
    if res["backup"]:
        print(f"[guard] INFO: first start of version {version}: backup saved to {res['backup']}", flush=True)
    print(f"[guard] INFO: OK: restored network matches coordinator_backup.json ({res['network']}); "
          f"configuration.yaml {'patched' if res['patched'] else 'already up to date'}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
