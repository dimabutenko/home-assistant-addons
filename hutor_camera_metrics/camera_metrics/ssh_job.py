"""SSH poll job: kernel log and link/CPU/memory counters from the camera shell ("Protect Shell", interactive only).

Read-only for the camera: ONE session per run, a hard whitelist of commands (anything else raises before it is sent),
a 30 s deadline per run. A refused login pauses the job (and the ISAPI polling that shares the account) for at least
36 minutes and is never retried in a loop (the camera locks the account after 5 failed logins for 30 minutes).
run_safe never raises, so a broken job cannot stop the metrics loop.

Time policy: the event time of a kernel line comes from the camera, in UTC. dmesg stamps are seconds since boot;
the newest stamp (the buffer ends with a noise line every ~1.2 s) is the uptime at the poll, paired with the camera
clock from getDateInfo (camera wall clock = UTC, see diag.TZ_HOURS; UTC+3 Minsk before 2026-12-24). Accuracy about +-2 s.
"""
import logging
import time
import urllib.error
from pathlib import Path

from . import analysis, diag, diag_job, ssh_parse
from .camera import AuthError, LOCKOUT_SECONDS

# Exact strings only. Never add reset, updateCamera, setIp, setGateway, setPort, setDebug, debug, redirect or any set*.
ALLOWED = frozenset(("getDateInfo", "dmesg", "getPreviewStatus", "ifconfig", "top -b -n 1", "diagnose 2", "diagnose 1"))
ORDER = ("getDateInfo", "dmesg", "getPreviewStatus", "ifconfig", "top -b -n 1", "diagnose 2", "diagnose 1")
RUN_DEADLINE_S = 30
MIN_BACKOFF_S = 36 * 60            # above the 30 min account lock
MAX_BACKOFF_S = 30 * 60            # cap for errors that are not a refused login
MIN_INTERVAL_S, MAX_INTERVAL_S = 60, 600
HEALTHY_INTERVALS = 3              # ssh_poll_ok within this many intervals = the dump may drop kernel lines
MAX_FUTURE_S = 540                 # Loki rejects lines too far in the future
LOKI_BATCH = 2000
LABEL = {"camera": "hutor"}
log = logging.getLogger("hcm.ssh")


class SshError(Exception):
    """Connection, protocol or deadline problem (never carries credentials)."""


class CommandNotAllowed(Exception):
    pass


def check_allowed(cmd):
    if cmd not in ALLOWED:
        raise CommandNotAllowed("command is not on the whitelist: %r" % (cmd[:40],))


class Shell:
    """One interactive session. paramiko is imported lazily so that the parsers and tests need no SSH library."""

    def __init__(self, host, port, user, password, deadline_s=RUN_DEADLINE_S, clock=time.monotonic):
        import paramiko
        self._clock = clock
        self._end = clock() + deadline_s
        self._client = paramiko.SSHClient()
        self._client.set_missing_host_key_policy(paramiko.AutoAddPolicy())   # the key changes with a camera reset
        try:
            self._client.connect(host, port, user, password, look_for_keys=False, allow_agent=False,
                                 timeout=10, banner_timeout=10, auth_timeout=10)
            self._sh = self._client.invoke_shell(width=200, height=50)
        except paramiko.AuthenticationException:
            self.close()
            raise AuthError("SSH login refused") from None
        except (paramiko.SSHException, OSError, EOFError) as e:
            self.close()
            raise SshError("connect: %s" % type(e).__name__) from None
        self._read()                                   # banner and the first prompt

    def _read(self):
        buf, last = b"", self._clock()
        while True:
            now = self._clock()
            if now > self._end:
                raise SshError("deadline of %d s exceeded" % RUN_DEADLINE_S)
            if self._sh.recv_ready():
                buf += self._sh.recv(65536)
                last = self._clock()
            else:
                if buf.endswith(b"# ") and now - last > 0.4:     # the prompt, and the output stayed quiet
                    return buf.decode("utf-8", "replace")
                if self._sh.closed:
                    raise SshError("session closed")
                time.sleep(0.05)

    def run(self, cmd):
        check_allowed(cmd)
        self._sh.send(cmd + "\n")
        return self._read()

    def close(self):
        try:
            self._client.close()
        except Exception:      # noqa: BLE001
            pass


def metric_samples(p):
    """p: dict of the parsed results (keys preview, ifconfig, top, meminfo, irq optional) -> [(name, labels, value)]."""
    s = []
    pv = p.get("preview")
    if pv:
        s += [("hutor_cam_preview_capture_fps", dict(LABEL), pv["fps"]),
              ("hutor_cam_record_active", dict(LABEL), pv["recording"]),
              ("hutor_cam_playback_links", dict(LABEL), pv["playback"])]
        s += [("hutor_cam_preview_links", dict(LABEL, ch=ch), n) for ch, n in sorted(pv["links"].items())]
        for st in ("main", "sub", "third"):
            s.append(("hutor_cam_preview_clients", dict(LABEL, stream=st), pv["clients"].get(st, 0)))
            s.append(("hutor_cam_preview_overlapped_times", dict(LABEL, stream=st), pv["overlapped"].get(st, 0)))
    for iface in ("eth0", "br0"):
        d = (p.get("ifconfig") or {}).get(iface)
        if d:
            for k in ("rx_packets", "rx_errors", "rx_dropped", "rx_overruns", "rx_bytes",
                      "tx_packets", "tx_errors", "tx_dropped", "tx_overruns", "tx_bytes"):
                s.append(("hutor_cam_net_%s_total" % k, dict(LABEL, iface=iface), d[k]))
    t = p.get("top")
    if t:
        s += [("hutor_cam_top_cpu_percent", dict(LABEL, mode=k), v) for k, v in sorted(t["cpu"].items())]
        s += [("hutor_cam_load", dict(LABEL, window=w), v) for w, v in zip(("1m", "5m", "15m"), t["load"])]
    s += [("hutor_cam_meminfo_kb", dict(LABEL, field=k), v) for k, v in sorted((p.get("meminfo") or {}).items())]
    s += [("hutor_cam_irq_total", dict(LABEL, name=k), v) for k, v in sorted((p.get("irq") or {}).items())]
    return s


class SshJob:
    def __init__(self, opts, cam, data_dir, push_metrics, push_logs=diag_job.push_loki, shell_factory=Shell,
                 clock=time.time):
        self.o = opts
        self.cam = cam
        self.dir = Path(data_dir) / "ssh"
        self.state_path = self.dir / "state.json"
        self.push_metrics = push_metrics
        self.push_logs = push_logs
        self.shell_factory = shell_factory
        self.clock = clock
        self.enabled = bool(opts.get("ssh_enabled"))
        self.interval = min(MAX_INTERVAL_S, max(MIN_INTERVAL_S, int(opts.get("ssh_interval", 120))))
        self.port = int(opts.get("ssh_port", 22))
        self._dry = False

    def _save(self, st):
        if not self._dry:
            diag.save_state(self.state_path, st)

    def due(self):
        return self.enabled and self.clock() >= diag.load_state(self.state_path).get("next_due", 0)

    def healthy(self):
        """True while the last successful poll is at most HEALTHY_INTERVALS intervals old (the dump then drops kernel lines)."""
        if not self.enabled:
            return False
        ok = diag.load_state(self.state_path).get("last_ok")
        return ok is not None and self.clock() - ok <= HEALTHY_INTERVALS * self.interval

    def _push(self, samples, now):
        if self._dry:
            return
        try:
            self.push_metrics(analysis.prometheus_text(samples, int(now * 1000)))
        except (urllib.error.URLError, OSError) as e:
            log.warning("push of SSH metrics failed (%s)", type(e).__name__)

    def _fail(self, st, why, auth, started):
        now = self.clock()
        st["fails"] = st.get("fails", 0) + 1
        delay = max(self.interval, MIN_BACKOFF_S) if auth else min(MAX_BACKOFF_S, self.interval * 2 ** (st["fails"] - 1))
        st["next_due"] = now + delay
        st["last_error"] = why
        self._save(st)
        if auth and not self._dry:
            self.cam.lock()                       # the account is shared with the ISAPI polling: stop it too
        log.warning("SSH poll failed (%s); next try in %d minutes", why, delay // 60)
        self._push([("hutor_cam_ssh_poll_ok", dict(LABEL), 0),
                    ("hutor_cam_ssh_poll_duration_seconds", dict(LABEL), round(time.monotonic() - started, 2))], now)

    def run_safe(self, **kw):
        """Never raises: a broken SSH job must not stop the metrics loop."""
        try:
            return self.run(**kw)
        except Exception as e:      # noqa: BLE001
            log.warning("SSH job failed: %s", type(e).__name__)
            return None

    def run(self, dry=False):
        self._dry = dry
        st = diag.load_state(self.state_path)
        if self.cam.is_locked():
            log.info("SSH poll skipped: camera access is paused after a failed login")
            st["next_due"] = self.clock() + max(self.interval, self.cam.lock_remaining())
            self._save(st)
            return None
        started = time.monotonic()
        raws, date_at = {}, None
        try:
            shell = self.shell_factory(self.o["camera_host"], self.port, self.o["camera_user"], self.o["camera_password"])
            try:
                for cmd in ORDER:
                    raws[cmd] = shell.run(cmd)
                    if cmd == "getDateInfo":
                        date_at = self.clock()          # the camera clock is compared with ours at this moment
            finally:
                shell.close()
        except AuthError as e:
            self._fail(st, str(e), True, started)
            return None
        except SshError as e:
            self._fail(st, str(e), False, started)
            return None
        duration = time.monotonic() - started
        now = self.clock()
        try:
            return self.process(raws, st, now, duration, dry, date_at)
        except ssh_parse.ParseError as e:
            self._fail(st, "unusable output: %s" % e, False, started)
            return None

    def process(self, raws, st, now, duration, dry, date_at=None):
        """Parse, dedupe, push to Loki and VictoriaMetrics, update st and save it. Returns the report text."""
        body = {c: ssh_parse.clean(raws[c], c) for c in raws}
        cam_epoch = ssh_parse.parse_date(body["getDateInfo"], now)       # these two are needed for the log lines
        entries, noise, last = ssh_parse.parse_dmesg(body["dmesg"])
        if last is None:
            raise ssh_parse.ParseError("dmesg is empty")
        skew = cam_epoch - (date_at if date_at is not None else now)
        if abs(skew) > 300:
            log.warning("camera clock differs from the add-on clock by %d s; log times follow the camera clock", skew)
        parsed = {}
        for key, cmd, fn in (("preview", "getPreviewStatus", ssh_parse.parse_preview),
                             ("ifconfig", "ifconfig", ssh_parse.parse_ifconfig),
                             ("top", "top -b -n 1", ssh_parse.parse_top),
                             ("meminfo", "diagnose 2", ssh_parse.parse_meminfo),
                             ("irq", "diagnose 1", ssh_parse.parse_interrupts)):
            try:
                parsed[key] = fn(body[cmd])
            except ssh_parse.ParseError as e:
                log.warning("SSH %s: %s, those metrics are skipped", cmd, e)
        boot = st.get("boot", 0)
        cursor, at_cursor = st.get("cursor", -1.0), set(st.get("at_cursor", []))
        if st.get("last_uptime") is not None and last < st["last_uptime"] - 1:
            boot += 1                                               # uptime went backwards: the camera rebooted
            cursor, at_cursor = -1.0, set()
        new, too_old = [], 0
        for stext, stamp, text in entries:
            key = "%s|%s" % (stext, diag._crc(text))
            if stamp > cursor or (stamp == cursor and key not in at_cursor):
                epoch = cam_epoch - (last - stamp)
                if now - epoch > diag_job.LOKI_MAX_AGE_S or epoch - now > MAX_FUTURE_S:
                    too_old += 1                                    # Loki would reject it; only counted
                else:
                    new.append((epoch, "bsp", text, stext, key))
        new_noise = sum(1 for x in noise if x > cursor)
        loki_ok = True
        if not dry and self.o.get("loki_url"):
            try:
                for i in range(0, len(new), LOKI_BATCH):
                    self.push_logs(self.o["loki_url"], diag.loki_payload(new[i:i + LOKI_BATCH]))
            except (urllib.error.URLError, OSError) as e:
                loki_ok = False
                log.warning("push to Loki failed (%s): the lines are sent again with the next poll", type(e).__name__)
        elif not dry:
            log.warning("loki_url is empty: kernel lines are not sent")
        if loki_ok:
            st["cursor"] = last
            st["at_cursor"] = [k for _, _, _, s, k in new if float(s) == last]
            st["drop_total"] = st.get("drop_total", 0) + new_noise
        st["boot"] = boot
        st["last_uptime"] = last
        st["last_ok"] = now
        st["next_due"] = now + self.interval
        st["fails"] = 0
        st.pop("last_error", None)
        self._save(st)
        samples = metric_samples(parsed)
        samples += [("hutor_cam_ssh_poll_ok", dict(LABEL), 1),
                    ("hutor_cam_ssh_poll_duration_seconds", dict(LABEL), round(duration, 2)),
                    ("hutor_cam_ssh_clock_skew_seconds", dict(LABEL), round(skew, 1)),
                    ("hutor_cam_ssh_loki_ok", dict(LABEL), 1 if loki_ok else 0),
                    ("hutor_cam_dmesg_drop_caches_total", dict(LABEL), st.get("drop_total", 0) + (0 if loki_ok else new_noise))]
        self._push(samples, now)
        log.info("SSH poll: %d kernel lines new, %d noise lines counted, %d too old/new for Loki, %d metrics, %.1f s",
                 len(new), new_noise, too_old, len(samples), duration)
        return "kernel lines new: %d (noise counted: %d, outside the Loki window: %d)\nboot %d, kernel uptime %.1f s, " \
               "clock skew %.1f s\nmetrics: %d\n%s" % (len(new), new_noise, too_old, boot, last, skew, len(samples),
                                                      "\n".join("  [%.3f] %s" % (e, t[:100]) for e, _, t, _, _ in new[:10]))
