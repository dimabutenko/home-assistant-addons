"""Diagnostics job: hourly download of the camera diagnostic dump, significant lines to Loki, counters to VictoriaMetrics.

Read-only for the camera (one GET of System/diagnosedData, administrator users only). Any failure of the download
pauses the job for at least 36 minutes and never retries; it cannot break the metrics loop (run_safe never raises).
"""
import json
import logging
import time
import urllib.error
import urllib.request
from pathlib import Path

from . import analysis, diag
from .camera import AuthError, CameraError

PATH = "System/diagnosedData"
MAX_DUMP_BYTES = 16 * 1024 * 1024
DOWNLOAD_DEADLINE_S = 120
DOWNLOAD_TIMEOUT_S = 30
MIN_BACKOFF_S = 36 * 60            # above the 30 min account lock
MIN_INTERVAL_S = 3600
LOKI_MAX_AGE_S = 6.5 * 86400       # Loki default reject_old_samples_max_age is 7 days
LOKI_BATCH = 2000
log = logging.getLogger("hcm.diag")


def format_report(dump, info, top=5):
    out = ["lines seen: %d" % dump.seen,
           "lines kept: %d" % len(dump.kept),
           "lines new after dedupe: %d (older than the Loki age limit, not sent: %d)" % (info["new"], info["too_old"]),
           "top %d kept patterns:" % top]
    for (reason, shp), n in diag.top_patterns(dump, top):
        out.append("  %5d  [%s] %s" % (n, reason, shp))
    return "\n".join(out)


def push_loki(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"), method="POST",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        r.read()


class DiagJob:
    def __init__(self, opts, cam, data_dir, push_metrics, clock=time.time, kernel_from_ssh=lambda: False):
        self.kernel_from_ssh = kernel_from_ssh      # True while the SSH poll is healthy: kernel lines are not taken from the dump
        self.o = opts
        self.cam = cam
        self.dir = Path(data_dir) / "diag"
        self.state_path = self.dir / "state.json"
        self.push_metrics = push_metrics
        self.clock = clock
        self.enabled = bool(opts.get("diag_enabled"))
        self.interval = max(MIN_INTERVAL_S, int(opts.get("diag_interval_h", 1)) * 3600)
        self._dry = False

    def _save(self, st):
        if not self._dry:             # a dry run leaves no files behind
            diag.save_state(self.state_path, st)

    def due(self):
        if not self.enabled:
            return False
        st = diag.load_state(self.state_path)
        now = self.clock()
        if "next_due" not in st:               # first start: wait a full interval, never download right on deploy
            st["next_due"] = now + self.interval
            diag.save_state(self.state_path, st)
        return now >= st["next_due"]

    def _fail(self, st, why):
        st["next_due"] = self.clock() + max(self.interval, MIN_BACKOFF_S)
        st["last_error"] = why
        self._save(st)
        log.warning("diagnostic dump not collected (%s); next try in at least %d minutes", why, MIN_BACKOFF_S // 60)

    def fetch(self):
        return self.cam.get(PATH, timeout=DOWNLOAD_TIMEOUT_S, max_bytes=MAX_DUMP_BYTES,
                            deadline_s=DOWNLOAD_DEADLINE_S, forbidden_is_auth=True)

    def run_safe(self, **kw):
        """Never raises: a broken diagnostics job must not stop the metrics loop."""
        try:
            return self.run(**kw)
        except Exception as e:      # noqa: BLE001
            log.warning("diagnostics job failed: %s", type(e).__name__)
            return None

    def run(self, dry=False):
        self._dry = dry
        st = diag.load_state(self.state_path)
        if self.cam.is_locked():
            log.info("diagnostics skipped: camera polling is paused after a failed login")
            st["next_due"] = self.clock() + max(self.interval, self.cam.lock_remaining())
            self._save(st)
            return None
        try:
            data = self.fetch()
        except AuthError as e:
            self._fail(st, str(e))
            return None
        except CameraError as e:
            self._fail(st, str(e))
            return None
        text = data.decode("utf-8", errors="replace")
        try:
            dump = diag.parse(text, now=self.clock())
        except diag.DiagError as e:
            self._fail(st, "unusable dump: %s" % e)
            return None
        now = self.clock()
        report = self.process(dump, st, now, dry)
        st["next_due"] = now + self.interval
        st.pop("last_error", None)
        st["last_ok"] = now
        self._save(st)
        return report

    def process(self, dump, st, now, dry):
        """Dedupe, push to Loki and VictoriaMetrics, update st (the caller saves it). Returns the report text."""
        new, info = diag.plan(dump, st, LOKI_MAX_AGE_S, now, drop_kernel=self.kernel_from_ssh())
        snap = (dump.collect_epoch, "bsp", diag.snapshot_line(dump))
        loki_ok = True
        if not dry and self.o.get("loki_url"):
            try:
                for i in range(0, len(new), LOKI_BATCH):
                    push_loki(self.o["loki_url"], diag.loki_payload(new[i:i + LOKI_BATCH]))
                push_loki(self.o["loki_url"], diag.loki_payload([snap]))
            except (urllib.error.URLError, OSError) as e:
                loki_ok = False
                log.warning("push to Loki failed (%s): the lines are sent again with the next dump", type(e).__name__)
        elif not dry:
            loki_ok = False
            log.warning("loki_url is empty: significant lines are not sent")
        st["boot"] = info["boot"]
        if loki_ok:
            st["seen"] = info["seen"]
        if dump.anchor_up is not None:
            st["last_uptime"] = dump.anchor_up
        samples = diag.metric_samples(dump)
        samples += [("hutor_cam_diag_lines_seen", {"camera": "hutor"}, dump.seen),
                    ("hutor_cam_diag_lines_kept", {"camera": "hutor"}, len(dump.kept)),
                    ("hutor_cam_diag_lines_new", {"camera": "hutor"}, info["new"]),
                    ("hutor_cam_diag_loki_ok", {"camera": "hutor"}, 1 if loki_ok else 0)]
        if not dry:
            try:
                self.push_metrics(analysis.prometheus_text(samples, int(dump.collect_epoch * 1000)))
            except (urllib.error.URLError, OSError) as e:
                log.warning("push of diagnostics metrics failed (%s)", type(e).__name__)
        log.info("diagnostics: seen %d, kept %d, new %d, too old for Loki %d, FLD pairs %d",
                 dump.seen, len(dump.kept), info["new"], info["too_old"], dump.fld_starts)
        return format_report(dump, info)
