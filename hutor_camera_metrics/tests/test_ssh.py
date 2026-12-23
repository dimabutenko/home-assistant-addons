"""Run from the add-on folder: python tests/test_ssh.py   (no camera, no network, no paramiko).

The fixtures in tests/fixtures/ are real outputs of the camera shell (2026-12-23); the camera clock is UTC+3 (Minsk).
"""
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))
from camera_metrics import diag, ssh_job, ssh_parse  # noqa: E402
from camera_metrics.camera import AuthError  # noqa: E402

diag.TZ_HOURS = 3   # these fixtures were recorded while the camera clock was UTC+3 (before 2026-12-24)
from test_diag import make_dump  # noqa: E402

FIX = HERE / "fixtures"
FILES = {"getDateInfo": "getDateInfo", "dmesg": "dmesg", "getPreviewStatus": "getPreviewStatus", "ifconfig": "ifconfig",
         "top -b -n 1": "top", "diagnose 2": "diagnose2", "diagnose 1": "diagnose1"}
CAM_EPOCH = 1798029454.0            # "Wed Dec 23 15:37:34 UTC 2026" on the camera = 12:37:34 UTC
LAST = 67331.093302                 # newest dmesg stamp of the fixture


def raw(name):
    return (FIX / (name + ".txt")).read_text(encoding="utf-8")


def body(cmd):
    return ssh_parse.clean(raw(FILES[cmd]), cmd)


def raws(**over):
    d = {c: raw(f) for c, f in FILES.items()}
    d.update(over)
    return d


def dmesg_raw(lines):
    return "dmesg\r\n" + "\r\n".join(lines) + "\r\n# "


def date_raw(epoch):
    import datetime as dt
    t = dt.datetime.fromtimestamp(epoch + 3 * 3600, dt.timezone.utc)
    return "getDateInfo\r\n%s UTC %d\r\n# " % (t.strftime("%a %b %d %H:%M:%S"), t.year)


class Cam:
    def __init__(self):
        self.locked = False
        self.until = 0

    def is_locked(self):
        return self.locked

    def lock_remaining(self):
        return self.until

    def lock(self):
        self.locked = True
        self.until = 2100


class FakeShell:
    def __init__(self, data, sent):
        self.data, self.sent = data, sent

    def run(self, cmd):
        ssh_job.check_allowed(cmd)
        self.sent.append(cmd)
        return self.data[cmd]

    def close(self):
        self.sent.append("<close>")


class Clock:
    def __init__(self, t):
        self.t = t

    def __call__(self):
        return self.t


class Parsers(unittest.TestCase):
    def test_dmesg(self):
        entries, noise, last = ssh_parse.parse_dmesg(body("dmesg"))
        self.assertEqual(len(entries), 1)
        self.assertTrue(entries[0][2].startswith("ctl_ipp_int_ime_path_adj"))
        self.assertEqual(len(noise), 33)
        self.assertEqual(last, LAST)

    def test_date_is_utc_from_minsk_clock(self):
        self.assertEqual(ssh_parse.parse_date(body("getDateInfo")), CAM_EPOCH)

    def test_preview(self):
        p = ssh_parse.parse_preview(body("getPreviewStatus"))
        self.assertEqual((p["fps"], p["width"], p["height"]), (20, 4608, 2592))
        self.assertEqual(p["links"], {"1": 1, "2": 0, "3": 1})
        self.assertEqual(p["playback"], 0)
        self.assertEqual(p["recording"], 0)
        self.assertEqual(p["clients"], {"main": 1, "third": 1})
        self.assertEqual(p["overlapped"], {"main": 48, "third": 0})

    def test_ifconfig(self):
        i = ssh_parse.parse_ifconfig(body("ifconfig"))
        self.assertEqual(set(i), {"br0", "eth0", "lo", "vethf09nu51c"})
        self.assertEqual(i["eth0"]["rx_dropped"], 2244)
        self.assertEqual(i["eth0"]["tx_bytes"], 141539924508)
        self.assertEqual(i["eth0"]["rx_packets"], 32723672)

    def test_top(self):
        t = ssh_parse.parse_top(body("top -b -n 1"))
        self.assertEqual(t["cpu"]["usr"], 30.0)
        self.assertEqual(t["cpu"]["sirq"], 20.0)
        self.assertEqual(t["load"], (74.39, 75.01, 75.13))

    def test_meminfo_and_interrupts(self):
        m = ssh_parse.parse_meminfo(body("diagnose 2"))
        self.assertEqual((m["MemTotal"], m["MemAvailable"], m["CmaFree"]), (362200, 63780, 11960))
        irq = ssh_parse.parse_interrupts(body("diagnose 1"))
        self.assertEqual(irq["eth"], 17378122)
        self.assertEqual(irq["nand"], 4241669)

    def test_garbage_raises(self):
        for fn in (ssh_parse.parse_date, ssh_parse.parse_preview, ssh_parse.parse_ifconfig, ssh_parse.parse_top,
                   ssh_parse.parse_meminfo, ssh_parse.parse_interrupts):
            with self.assertRaises(ssh_parse.ParseError):
                fn(["Input error", "something"])

    def test_clean_removes_echo_prompt_and_escapes(self):
        self.assertEqual(ssh_parse.clean("top\r\n\x1b[H\x1b[JMem: 1\r\n# ", "top"), ["Mem: 1"])


class Whitelist(unittest.TestCase):
    def test_allowed(self):
        for c in ssh_job.ORDER:
            ssh_job.check_allowed(c)

    def test_everything_else_raises(self):
        for c in ("reset", "updateCamera", "setIp 1.2.3.4", "setDebug -l 5 -m RTSP", "debug", "redirect", "psx-redirect",
                  "top", "dmesg -c", "diagnose 3", "diagnose 2; reset", "diagnose", "diag", "ifconfig eth0 down", "",
                  "dmesg\nreset", "setGateway", "setPort"):
            with self.assertRaises(ssh_job.CommandNotAllowed, msg=c):
                ssh_job.check_allowed(c)

    def test_shell_run_raises_before_sending(self):
        sh = ssh_job.Shell.__new__(ssh_job.Shell)

        class Chan:
            def send(self, _):
                raise AssertionError("must not be sent")
        sh._sh = Chan()
        with self.assertRaises(ssh_job.CommandNotAllowed):
            sh.run("reset")


class Job(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.cam = Cam()
        self.clock = Clock(CAM_EPOCH + 1)
        self.sent, self.metrics, self.logs, self.fail_logs = [], [], [], []
        self.data = raws()
        self.factory_error = None
        self.job = self.make()

    def make(self, **opts):
        o = {"ssh_enabled": True, "ssh_interval": 120, "camera_host": "h", "camera_user": "u", "camera_password": "p",
             "loki_url": "http://loki/push"}
        o.update(opts)

        def factory(*a):
            if self.factory_error:
                raise self.factory_error
            return FakeShell(self.data, self.sent)

        def push_logs(url, payload):
            if self.fail_logs:
                raise urllib.error.URLError("down")
            self.logs.append(payload)
        return ssh_job.SshJob(o, self.cam, self.tmp.name, self.metrics.append, push_logs, factory, self.clock)

    def lines(self):
        return [v for p in self.logs for s in p["streams"] for v in s["values"]]

    def test_first_poll_sends_line_with_device_time_in_utc(self):
        self.assertIsNotNone(self.job.run_safe())
        self.assertEqual(self.sent, list(ssh_job.ORDER) + ["<close>"])
        v = self.lines()
        self.assertEqual(len(v), 1)
        ts = int(v[0][0]) / 1e9
        self.assertAlmostEqual(ts, CAM_EPOCH - (LAST - 66959.927109), places=3)       # 12:31:22 UTC, not receipt time
        stream = self.logs[0]["streams"][0]["stream"]
        self.assertEqual(stream, {"producer": "camera", "name": "bsp"})
        text = "\n".join(self.metrics)
        for name in ("hutor_cam_ssh_poll_ok{camera=\"hutor\"} 1", "hutor_cam_dmesg_drop_caches_total{camera=\"hutor\"} 33",
                     "hutor_cam_net_rx_dropped_total{camera=\"hutor\",iface=\"eth0\"} 2244", "hutor_cam_load{",
                     "hutor_cam_meminfo_kb{", "hutor_cam_irq_total{", "hutor_cam_preview_clients{", "clock_skew_seconds"):
            self.assertIn(name, text)

    def test_no_duplicates_and_noise_counted_once(self):
        self.job.run_safe()
        self.clock.t += 120
        self.job.run_safe()
        self.assertEqual(len(self.lines()), 1)
        self.assertIn('hutor_cam_dmesg_drop_caches_total{camera="hutor"} 33', self.metrics[-1])

    def test_only_new_lines_after_the_cursor(self):
        self.job.run_safe()
        old = body("dmesg")
        extra = ["[67340.500000] WRN: new thing", "[67341.700000] sh (1): drop_caches: 3"]
        self.data["dmesg"] = dmesg_raw([l for l in old if l.startswith("[")] + extra)
        self.data["getDateInfo"] = date_raw(CAM_EPOCH + 10)
        self.clock.t += 120
        self.job.run_safe()
        v = self.lines()
        self.assertEqual(len(v), 2)
        self.assertEqual(v[1][1], "WRN: new thing")
        self.assertAlmostEqual(int(v[1][0]) / 1e9, CAM_EPOCH + 10 - (67341.7 - 67340.5), places=3)
        self.assertIn('hutor_cam_dmesg_drop_caches_total{camera="hutor"} 34', self.metrics[-1])

    def test_reboot_starts_a_new_boot(self):
        self.job.run_safe()
        self.data["dmesg"] = dmesg_raw(["[1.000000] boot line", "[5.000000] sh (1): drop_caches: 3"])
        self.data["getDateInfo"] = date_raw(CAM_EPOCH + 600)
        self.clock.t += 600
        self.job.run_safe()
        self.assertEqual(diag.load_state(self.job.state_path)["boot"], 1)
        v = self.lines()
        self.assertEqual([x[1] for x in v][-1], "boot line")
        self.assertAlmostEqual(int(v[-1][0]) / 1e9, CAM_EPOCH + 600 - 4.0, places=3)

    def test_loki_failure_keeps_the_cursor(self):
        self.fail_logs = True
        self.job.run_safe()
        self.assertNotIn("cursor", diag.load_state(self.job.state_path))
        self.fail_logs = False
        self.clock.t += 120
        self.job.run_safe()
        self.assertEqual(len(self.lines()), 1)

    def test_lines_outside_the_loki_window_are_not_sent(self):
        self.clock.t = CAM_EPOCH + 7 * 86400          # the camera clock is a week behind
        self.job.run_safe()
        self.assertEqual(self.lines(), [])
        self.assertIn("clock_skew_seconds", "\n".join(self.metrics))

    def test_auth_failure_pauses_and_locks_and_never_loops(self):
        self.factory_error = AuthError("SSH login refused")
        self.assertIsNone(self.job.run_safe())
        st = diag.load_state(self.job.state_path)
        self.assertGreaterEqual(st["next_due"] - self.clock.t, ssh_job.MIN_BACKOFF_S)
        self.assertTrue(self.cam.locked)
        self.assertFalse(self.job.due())
        self.assertIn('hutor_cam_ssh_poll_ok{camera="hutor"} 0', self.metrics[-1])
        self.clock.t += 600
        self.assertFalse(self.job.due())               # still paused
        self.assertIsNone(self.job.run_safe())         # and a forced run is skipped while the camera is locked
        self.assertEqual(self.sent, [])

    def test_other_errors_back_off_with_a_cap(self):
        self.factory_error = ssh_job.SshError("connect: OSError")
        delays = []
        for _ in range(8):
            self.job.run_safe()
            delays.append(diag.load_state(self.job.state_path)["next_due"] - self.clock.t)
        self.assertEqual(delays[:3], [120, 240, 480])
        self.assertEqual(max(delays), ssh_job.MAX_BACKOFF_S)
        self.assertFalse(self.cam.locked)

    def test_unusable_output_is_a_failure_not_a_crash(self):
        self.data["dmesg"] = "dmesg\r\nInput error\r\n# "
        self.assertIsNone(self.job.run_safe())
        self.assertIn("unusable", diag.load_state(self.job.state_path)["last_error"])

    def test_run_safe_never_raises(self):
        self.factory_error = RuntimeError("boom")
        self.assertIsNone(self.job.run_safe())

    def test_one_broken_metric_command_does_not_stop_the_rest(self):
        self.data["top -b -n 1"] = "top -b -n 1\r\nInput error\r\n# "
        self.assertIsNotNone(self.job.run_safe())
        self.assertNotIn("hutor_cam_top_cpu_percent", "\n".join(self.metrics))
        self.assertIn("hutor_cam_meminfo_kb", "\n".join(self.metrics))

    def test_healthy_for_three_intervals(self):
        self.assertFalse(self.job.healthy())
        self.job.run_safe()
        self.assertTrue(self.job.healthy())
        self.clock.t += 3 * 120
        self.assertTrue(self.job.healthy())
        self.clock.t += 1
        self.assertFalse(self.job.healthy())

    def test_disabled_job_is_never_due_or_healthy(self):
        j = self.make(ssh_enabled=False)
        self.assertFalse(j.due())
        self.assertFalse(j.healthy())

    def test_interval_is_clamped(self):
        self.assertEqual(self.make(ssh_interval=5).interval, 60)
        self.assertEqual(self.make(ssh_interval=9999).interval, 600)

    def test_dry_run_leaves_nothing(self):
        self.assertIsNotNone(self.job.run_safe(dry=True))
        self.assertEqual((self.metrics, self.logs), ([], []))
        self.assertFalse(self.job.state_path.exists())


class DumpFilter(unittest.TestCase):
    def test_kernel_lines_are_dropped_while_ssh_is_healthy(self):
        dump = diag.parse(make_dump())
        n_kernel = sum(1 for r in dump.kept if r.kind == "kernel")
        self.assertGreater(n_kernel, 0)
        now = dump.collect_epoch
        out, _ = diag.plan(dump, {}, 7 * 86400, now)
        self.assertEqual(sum(1 for x in out if x[3].kind == "kernel"), n_kernel)
        out2, info2 = diag.plan(dump, {}, 7 * 86400, now, drop_kernel=True)
        self.assertEqual(sum(1 for x in out2 if x[3].kind == "kernel"), 0)
        self.assertEqual(len(out2), len(out) - n_kernel)
        self.assertFalse(any(k.startswith("k|") for k in info2["seen"]))      # not remembered either: fallback stays intact


if __name__ == "__main__":
    unittest.main()
