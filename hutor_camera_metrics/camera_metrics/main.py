"""Hutor Camera Metrics: read the Hutor camera (and optionally Frigate) and push metrics to VictoriaMetrics.

Read-only: nothing is ever written to the camera.
  python -m camera_metrics --once --dry-run    # one cycle, print the metrics, push nothing
  python -m camera_metrics --diag-file dump.txt   # parse a saved diagnostic dump, print the report; no network at all
  python -m camera_metrics --diag-once         # ONE live download of the diagnostic dump now (manual first run)
Credentials for a local run: HUTOR_CAM_USER / HUTOR_CAM_PASS (override the options file).
"""
import argparse
import json
import logging
import os
import signal
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

from . import analysis, diag, diag_job, ssh_job
from .camera import AuthError, Camera, CameraError, SNAPSHOT_PATH, fetch_url

# The Supervisor passes the version from config.yaml as the build argument BUILD_VERSION (see Dockerfile).
VERSION = os.environ.get("ADDON_VERSION") or "unknown"
LABEL = {"camera": "hutor"}
FRAMES = 3
FRAME_GAP_S = 0.6
MAX_PUSH_FAILURES = 10
BUNDLED_PRESETS = Path(__file__).resolve().parent.parent / "presets"
OVERRIDE_PRESETS = Path("/config/presets")
DEFAULTS = {"camera_host": "192.168.0.105", "camera_user": "", "camera_password": "", "frame_source": "camera",
            "frigate_url": "http://ccab4aaf-frigate:5000", "frigate_camera": "hutor_camera",
            "victoria_url": "http://1bd4a9fb-victoria-metrics:8428", "interval": 60, "log_level": "info",
            "diag_enabled": False, "diag_interval_h": 1,
            "ssh_enabled": False, "ssh_port": 22, "ssh_interval": 120,
            "loki_url": "http://896c87a1-alloy-logs:3500/loki/api/v1/push"}
SOFT_ERRORS = (CameraError, ET.ParseError, ValueError)
log = logging.getLogger("hcm")


def safe_url(url):
    """scheme://host/path without credentials, port or query, for logs."""
    p = urllib.parse.urlsplit(url)
    return "%s://%s%s" % (p.scheme, p.hostname or "?", p.path)


def load_options(path):
    opts = dict(DEFAULTS)
    try:
        opts.update(json.loads(Path(path).read_text(encoding="utf-8")))
    except (OSError, ValueError):
        pass
    if os.environ.get("HUTOR_CAM_USER"):
        opts["camera_user"] = os.environ["HUTOR_CAM_USER"]
    if os.environ.get("HUTOR_CAM_PASS"):
        opts["camera_password"] = os.environ["HUTOR_CAM_PASS"]
    return opts


class Collector:
    def __init__(self, opts, clock=time.monotonic):
        self.o = opts
        self.cam = Camera(opts["camera_host"], opts["camera_user"], opts["camera_password"], clock)
        self.last_preset = None
        self.last_up = None
        self.last_frame_ok = None
        self.lock_logged = False
        self._warned = {}

    # -- frames --
    def _grab(self):
        if self.o["frame_source"] == "frigate":
            return fetch_url("%s/api/%s/latest.jpg?h=720" % (self.o["frigate_url"].rstrip("/"), self.o["frigate_camera"]))
        return self.cam.get(SNAPSHOT_PATH)

    def frame_samples(self):
        grays, colour = [], None
        for i in range(FRAMES):
            if i:
                time.sleep(FRAME_GAP_S)
            g, colour = analysis.decode_frame(self._grab())
            grays.append(g)
        return analysis.frame_metrics(grays, colour)

    # -- one cycle: 1 System/status, 1 Image/channels/1, 1 mountingScenario, 3 snapshots (camera source) --
    def cycle(self):
        t0 = time.monotonic()
        ts_ms = int(time.time() * 1000)
        values, params, preset = {}, {}, None
        up = 0
        camera_ok = not self.cam.is_locked()

        if camera_ok:
            try:
                values.update(analysis.device_status(self.cam.get("System/status")))
                up = 1
            except AuthError as e:
                self._on_lock(e)
                camera_ok = False
            except SOFT_ERRORS as e:
                self._warn("camera did not answer System/status: %s", e)
                camera_ok = False
        if camera_ok:
            try:
                live = analysis.live_params(self.cam.get("Image/channels/1"),
                                            self.cam.get("Image/channels/1/mountingScenario"))
                params = analysis.numeric_params(live)
                presets, bad = analysis.load_presets(BUNDLED_PRESETS, OVERRIDE_PRESETS)
                for b in bad:
                    self._warn("preset file skipped: %s", b)
                preset, dist = analysis.match_preset(live, presets)
                if dist is not None:
                    values["preset_distance"] = dist
            except AuthError as e:
                self._on_lock(e)
                up = 0
            except SOFT_ERRORS as e:
                self._warn("camera settings not read: %s", e)

        frame_ok = 0
        if self.o["frame_source"] == "frigate" or (up and not self.cam.is_locked()):
            try:
                values.update(self.frame_samples())
                frame_ok = 1
            except AuthError as e:
                self._on_lock(e)
                up = 0
            except SOFT_ERRORS as e:
                self._warn("frames not read, frame metrics skipped: %s", e)
        if up:
            self.lock_logged = False

        self._state_changes(up, frame_ok, preset)
        values["up"] = up
        values["frame_ok"] = frame_ok
        values["cycle_seconds"] = time.monotonic() - t0
        samples = [("hutor_cam_" + k, dict(LABEL), v) for k, v in values.items()]
        samples += [("hutor_cam_param", dict(LABEL, name=k), v) for k, v in params.items()]
        if preset is not None:
            samples.append(("hutor_cam_preset_info", dict(LABEL, preset=preset), 1))
        return analysis.prometheus_text(samples, ts_ms)

    def _on_lock(self, err):
        if not self.lock_logged:
            self.lock_logged = True
            log.warning("camera login refused (%s): polling the camera is paused for %d minutes. Check camera_user and "
                        "camera_password; repeated wrong logins lock the account.", err, int(self.cam.lock_remaining() // 60))

    def _warn(self, msg, *args):
        """WARNING at most once per 10 minutes per message text, DEBUG otherwise."""
        now = time.monotonic()
        if now - self._warned.get(msg, -1e9) >= 600:
            self._warned[msg] = now
            log.warning(msg, *args)
        else:
            log.debug(msg, *args)

    def _state_changes(self, up, frame_ok, preset):
        if up != self.last_up:
            log.info("camera is %s", "up" if up else "down")
            self.last_up = up
        if frame_ok != self.last_frame_ok:
            log.info("frames are %s", "ok" if frame_ok else "not available")
            self.last_frame_ok = frame_ok
        if preset is not None and preset != self.last_preset:
            log.info("active preset: %s", preset)
            self.last_preset = preset


def push(base_url, text):
    url = base_url.rstrip("/") + "/api/v1/import/prometheus"
    req = urllib.request.Request(url, data=text.encode("utf-8"), method="POST", headers={"Content-Type": "text/plain"})
    with urllib.request.urlopen(req, timeout=20) as r:
        r.read()


def diag_offline(path):
    """Manual run on a saved dump: parse, dedupe against an empty state, print the report. Touches nothing."""
    text = Path(path).read_bytes().decode("utf-8", errors="replace")
    try:
        dump = diag.parse(text)
    except diag.DiagError as e:
        log.error("cannot read the dump: %s", e)
        return 1
    _, info = diag.plan(dump, {}, diag_job.LOKI_MAX_AGE_S, dump.collect_epoch)
    print(diag_job.format_report(dump, info))
    print("counters: enc lost frames %s, FLD pairs %d, RetransSegs %s, RTSP Send-Q max %s"
          % (dump.enc_lost, dump.fld_starts, dump.retrans_segs, dump.rtsp_sendq_max))
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--once", action="store_true", help="run one cycle and exit")
    ap.add_argument("--dry-run", action="store_true", help="print the metrics, do not push them")
    ap.add_argument("--options", default="/data/options.json")
    ap.add_argument("--diag-file", help="parse a saved diagnostic dump and print the report (no camera, no network)")
    ap.add_argument("--diag-once", action="store_true",
                    help="download the diagnostic dump from the camera once, now (one request, no retry)")
    ap.add_argument("--ssh-once", action="store_true",
                    help="ONE live SSH poll of the camera shell now (one session, no retry); with --dry-run nothing is pushed or saved")
    ap.add_argument("--data-dir", help="folder for the diag state (default: the folder of --options)")
    a = ap.parse_args(argv)
    opts = load_options(a.options)
    logging.basicConfig(level=getattr(logging, str(opts["log_level"]).upper(), logging.INFO),
                        format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    data_dir = a.data_dir or str(Path(a.options).resolve().parent)
    if a.diag_file:
        return diag_offline(a.diag_file)
    if not opts["camera_user"] or not opts["camera_password"]:
        log.error("camera_user and camera_password are not set")
        return 2
    log.info("Hutor Camera Metrics %s, python %s: camera=%s user=%s source=%s frigate=%s/%s victoria=%s interval=%ss%s",
             VERSION, sys.version.split()[0], opts["camera_host"], opts["camera_user"], opts["frame_source"],
             safe_url(opts["frigate_url"]), opts["frigate_camera"], safe_url(opts["victoria_url"]), opts["interval"],
             " (dry run)" if a.dry_run else "")
    col = Collector(opts)
    sshj = ssh_job.SshJob(opts, col.cam, data_dir, lambda text: push(opts["victoria_url"], text))
    job = diag_job.DiagJob(opts, col.cam, data_dir, lambda text: push(opts["victoria_url"], text),
                           kernel_from_ssh=sshj.healthy)
    if a.ssh_once:
        sshj.enabled = True                           # a manual run does not need the option
        report = sshj.run_safe(dry=a.dry_run)
        print(report if report else "no SSH poll was done (see the log above)")
        return 0 if report else 1
    if a.diag_once:
        report = job.run_safe(dry=a.dry_run)
        print(report if report else "no dump was collected (see the log above)")
        return 0 if report else 1
    if job.enabled:
        log.info("diagnostics enabled: every %d h, first run %d h after the start", job.interval // 3600,
                 job.interval // 3600)
    if sshj.enabled:
        log.info("SSH poll enabled: every %d s, port %d", sshj.interval, sshj.port)
    failures = 0
    if not (a.once or a.dry_run):
        # PID 1 ignores SIGTERM by default: the add-on was killed after 10 s (exit 137) and stayed in state "error".
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    while True:
        started = time.monotonic()
        text = col.cycle()
        log.debug("metrics:\n%s", text.rstrip())
        if a.dry_run:
            print(text, end="")
        else:
            try:
                push(opts["victoria_url"], text)
                if failures:
                    log.info("VictoriaMetrics is reachable again")
                failures = 0
            except (urllib.error.URLError, OSError) as e:
                failures += 1
                if failures in (1, 5) or failures >= MAX_PUSH_FAILURES:
                    log.error("push to VictoriaMetrics failed (%d in a row): %s", failures, type(e).__name__)
                if failures >= MAX_PUSH_FAILURES:
                    log.error("giving up, the Supervisor restarts the add-on")
                    return 1
        if sshj.due():
            report = sshj.run_safe()
            if report:
                log.debug("SSH report:\n%s", report)
        if job.due():
            report = job.run_safe()
            if report:
                log.debug("diagnostics report:\n%s", report)
        if a.once:
            return 0
        time.sleep(max(1.0, opts["interval"] - (time.monotonic() - started)))


if __name__ == "__main__":
    sys.exit(main())
