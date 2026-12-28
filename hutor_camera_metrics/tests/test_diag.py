"""Run from the add-on folder: python tests/test_diag.py   (no camera, no network).

The synthetic dump below follows the real format. The full-size test runs only when a saved real dump exists
(HUTOR_DIAG_SAMPLE, default C:\\temp\\camdiag_work\\diag.bin); it is read as text, nothing in it is executed.
"""
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from camera_metrics import diag, diag_job  # noqa: E402
from camera_metrics.camera import AuthError, CameraError  # noqa: E402

diag.TZ_HOURS = 3   # these fixtures were recorded while the camera clock was UTC+3 (before 2026-12-24)

SAMPLE = Path(os.environ.get("HUTOR_DIAG_SAMPLE", r"C:\temp\camdiag_work\diag.bin"))
# collection time 11:42:55 camera-local = 08:42:55 UTC, at kernel uptime 1295778.62
COLLECT = 1797756175.0


def make_dump(extra_kernel=(), extra_dsp=(), up=1295778.62, flash=()):
    esc = "\x1b[1;35m"
    lines = ["", "***module_bsp***", "", "date", "Sun Dec 20 11:42:54 UTC 2026", "", "diag",
             "[1295745.049201] WRN:ctl_ipp_util_bufsize() cal yuv size fail 0x00000000 0 0 0",
             "[1295745.742266] sh (30555): drop_caches: 3",
             "eZoomLensSupport           = 115",
             "net reboot count           = 0",
             "  1703 admin    1623m S    {ipc_exception} /home/process/davinci",
             "Tcp: RtoAlgorithm RtoMin RtoMax MaxConn ActiveOpens PassiveOpens AttemptFails EstabResets CurrEstab InSegs OutSegs RetransSegs InErrs OutRsts InCsumErrors",
             "Tcp: 1 200 120000 -1 1465 87820 65 860 9 406511443 1134474689 22507 0 339 0",
             "tcp        0 1159780 ::ffff:192.168.0.105:554 ::ffff:10.44.1.1:46274  ESTABLISHED ",
             "tcp        0   6464 ::ffff:192.168.0.105:554 ::ffff:10.44.1.1:52824  ESTABLISHED ",
             "tcp        0      0 :::554                  :::*                    LISTEN      ",
             "=========uptime======", "%.2f 855296.69" % up, "=========date========",
             "Sun Dec 20 11:42:55 UTC 2026", "=======version======="]
    lines += list(extra_kernel)
    lines += ["***bsp_pstore***", "", "***module_dsp***", "", "date", "Sun Dec 20 11:43:20 UTC 2026", "",
              "cat /home/dlog/err_*",
              "2026-12-5 11:46:48 %s[DSP][ERR]<1>[HW]<a.c><1080>:fopen /home/rules_info fail\x1b[0m" % esc,
              "2026-12-20 11:15:42 %s[DSP][WRN]<34>[DSP_FLD]<f.c><67>:[enc_0]FLD start! fps=20.000, viFps=20.000\x1b[0m" % esc,
              "2026-12-20 11:15:42 %s[DSP][WRN]<11>[DSP_FLD]<f.c><207>:[enc_0]FLD end!\x1b[0m" % esc,
              "2026-12-20 11:17:53 %s[DSP][WRN]<34>[DSP_FLD]<f.c><134>:[enc_1]FLD addone! rcv 20 frames cost 1546ms lost frame!\x1b[0m" % esc,
              "2026-12-20  9:01:02 %s[DSP][LOG]<11>[DSP_SYS]<s.c><1>:HostSetEncodeStatus chan = 0 ,err 0,success\x1b[0m" % esc,
              "2026-12-20 11:20:00 [DSP][LOG]<4>[IPVBC]<i.c><482>:link 1 disconnect arg 0x7f !!!",
              "    dtom_fld_stream", "-------------------- module enc_0 fld status start-----------------------",
              "total lost frame times:13426", "the last fld lost frame times:0",
              "-------------------- module enc_1 fld status start-----------------------",
              "total lost frame times:6770"]
    lines += list(extra_dsp)
    lines += ["***module_isp***", "<ISP>[ERROR][Chan:X][isp_json.c:575]: open /dav/cap.json failed(No such file)",
              "<ISP>[ERROR][Chan:X][isp_json.c:575]: open /dav/cap.json failed(No such file)",
              "***module_jx***", "Dec  5 11:46:59 jx.info hikdsp: [JX][UER][ch:0][DPT]gJxParam  0\r",
              "Dec 20 11:30:00 jx.info hikdsp: [JX][ERR] something broke",
              "***module_flash_log***",
              "[logID:15][2026-11-01 18:11:57][abnormal reboot]soft_wd_reboot[chan[1] continuous have no stream!]"]
    lines += list(flash)
    lines += ["***module_syslog_db***", "\x04\x02\x02\x02", "\ufffd", "***maintain_end***"]
    return "\r\n".join(lines) + "\r\n"


class ParseTests(unittest.TestCase):
    def setUp(self):
        self.d = diag.parse(make_dump())

    def test_blocks_and_anchor(self):
        self.assertIn("module_dsp", self.d.blocks)
        self.assertIn("module_jx", self.d.blocks)
        self.assertEqual(self.d.collect_epoch, COLLECT)

    def test_kernel_time_uses_uptime_anchor(self):
        k = [r for r in self.d.kept if r.kind == "kernel"][0]
        self.assertAlmostEqual(k.epoch, COLLECT - (1295778.62 - 1295745.049201), places=3)

    def test_wall_time_is_utc_plus_3(self):
        r = [r for r in self.d.kept if "FLD start" in r.text][0]
        self.assertEqual(r.epoch, COLLECT - (11 * 3600 + 42 * 60 + 55 - (11 * 3600 + 15 * 60 + 42)))
        self.assertEqual(r.raw, "2026-12-20 11:15:42")
        sy = [r for r in self.d.kept if "something broke" in r.text][0]
        self.assertEqual(sy.module, "other")
        self.assertEqual(sy.epoch, COLLECT - (12 * 60 + 55))     # year taken from the collection date

    def test_filter_keeps_and_drops(self):
        texts = "\n".join(r.text for r in self.d.kept)
        for must in ("cal yuv size fail", "fopen /home/rules_info fail", "FLD start!", "FLD end!", "rcv 20 frames cost",
                     "IPVBC", "soft_wd_reboot", "open /dav/cap.json failed", "something broke"):
            self.assertIn(must, texts)
        for must_not in ("drop_caches", "eZoomLensSupport", "net reboot count", "ipc_exception", "dtom_fld_stream",
                         "HostSetEncodeStatus", "gJxParam"):
            self.assertNotIn(must_not, texts)

    def test_modules(self):
        mods = {r.text[:12]: r.module for r in self.d.kept}
        self.assertEqual(mods["[1295745.049"], "bsp")
        self.assertEqual({r.module for r in self.d.kept if "FLD" in r.text}, {"dsp"})
        self.assertEqual([r.module for r in self.d.kept if "cap.json" in r.text], ["isp", "isp"])

    def test_control_characters_and_ansi_removed(self):
        for r in self.d.kept:
            self.assertNotIn("\x1b", r.text)
            self.assertNotIn("\x00", r.text)
            self.assertLessEqual(len(r.text), diag.MAX_LINE)

    def test_counters(self):
        self.assertEqual(self.d.enc_lost, {"0": 13426, "1": 6770})
        self.assertEqual(self.d.fld_starts, 1)
        self.assertEqual(self.d.fld_ends, 1)
        self.assertEqual(self.d.retrans_segs, 22507)
        self.assertEqual(self.d.rtsp_sendq_max, 1159780)
        self.assertEqual(self.d.rtsp_sessions, 2)
        names = {(n, tuple(sorted(l.items()))) for n, l, _ in diag.metric_samples(self.d)}
        self.assertIn(("hutor_cam_enc_lost_frame_total", (("camera", "hutor"), ("chn", "0"))), names)

    def test_not_a_dump(self):
        with self.assertRaises(diag.DiagError):
            diag.parse("hello\nworld\n")


class DedupeTests(unittest.TestCase):
    def run_plan(self, text, st, now=COLLECT + 60):
        d = diag.parse(text)
        new, info = diag.plan(d, st, diag_job.LOKI_MAX_AGE_S, now)
        st = dict(st, seen=info["seen"], boot=info["boot"], last_uptime=d.anchor_up)
        return d, new, info, st

    def test_second_identical_dump_has_nothing_new(self):
        _, new, info, st = self.run_plan(make_dump(), {})
        self.assertGreater(len(new), 5)
        self.assertEqual(info["too_old"], 2)       # the 5 Dec DSP line and the November flash-log line are over the Loki age limit
        _, new2, info2, _ = self.run_plan(make_dump(), st, COLLECT + 3600)
        self.assertEqual(new2, [])
        self.assertEqual(info2["new"], 0)

    def test_overlap_sends_only_new_lines_even_if_anchor_moves(self):
        _, _, _, st = self.run_plan(make_dump(), {})
        nxt = make_dump(extra_dsp=["2026-12-20 12:30:00 [DSP][WRN]<1>[X]<x.c><1>:brand new warning"],
                        up=1295778.62 + 3600)       # an hour later the uptime anchor differs, the old lines stay
        _, new, info, _ = self.run_plan(nxt, st, COLLECT + 3600)
        self.assertEqual([x[2] for x in new if "brand new" in x[2]], ["2026-12-20 12:30:00 [DSP][WRN]<1>[X]<x.c><1>:brand new warning"])
        self.assertEqual(info["new"], 1)

    def test_same_text_in_the_same_second_counts_twice(self):
        line = "2026-12-20 11:50:00 [DSP][WRN]<1>[X]<x.c><1>:dup"
        _, new, _, st = self.run_plan(make_dump(extra_dsp=[line, line]), {})
        self.assertEqual(sum(1 for x in new if x[2] == line), 2)
        _, new2, _, _ = self.run_plan(make_dump(extra_dsp=[line, line, line]), st, COLLECT + 3600)
        self.assertEqual(sum(1 for x in new2 if x[2] == line), 1)

    def test_lines_of_one_second_keep_dump_order(self):
        a = "2026-12-20 11:50:00 [DSP][WRN]<1>[X]<x.c><1>:first"
        b = "2026-12-20 11:50:00 [DSP][WRN]<1>[X]<x.c><1>:second"
        _, new, _, st = self.run_plan(make_dump(extra_dsp=[a, b, a]), {})
        ours = [v for s in diag.loki_payload(new)["streams"] for v in s["values"] if v[1] in (a, b)]
        self.assertEqual([v[1] for v in ours], [a, b, a])
        ts = [int(v[0]) for v in ours]
        self.assertEqual(len(set(ts)), 3)
        self.assertEqual(ts, sorted(ts))
        # a line added to an already sent second goes after the sent ones
        _, new2, _, _ = self.run_plan(make_dump(extra_dsp=[a, b, a, b]), st, COLLECT + 3600)
        later = [int(v[0]) for s in diag.loki_payload(new2)["streams"] for v in s["values"] if v[1] == b]
        self.assertEqual(len(later), 1)
        self.assertGreater(later[0], ts[-1])

    def test_untimestamped_lines_are_folded_with_a_count(self):
        d, new, _, _ = self.run_plan(make_dump(), {})
        folded = [x for x in new if "cap.json" in x[2]]
        self.assertEqual(len(folded), 1)
        self.assertTrue(folded[0][2].endswith("[x2]"))
        self.assertEqual(folded[0][0], d.collect_epoch)

    def test_reboot_resets_kernel_keys(self):
        _, _, _, st = self.run_plan(make_dump(), {})
        rebooted = make_dump(up=500.0).replace("[1295745.", "[    495.")   # a new boot, uptime restarted
        _, new, info, _ = self.run_plan(rebooted, dict(st, last_uptime=1295778.62), COLLECT + 7200)
        self.assertEqual(info["boot"], 1)
        self.assertTrue(any("cal yuv size fail" in x[2] for x in new))

    def test_loki_payload(self):
        _, new, _, _ = self.run_plan(make_dump(), {})
        p = diag.loki_payload(new)
        mods = {s["stream"]["name"] for s in p["streams"]}
        self.assertTrue({"dsp", "bsp", "isp"} <= mods)
        for s in p["streams"]:
            # raw input labels only; Alloy 40-push.alloy sets site/device/source/service_name
            self.assertEqual(set(s["stream"]), {"producer", "name"})
            self.assertEqual(s["stream"]["producer"], "camera")
            self.assertRegex(s["stream"]["name"], r"^[a-z]+$")
            ts = [int(v[0]) for v in s["values"]]
            self.assertEqual(ts, sorted(ts))
            self.assertTrue(all(1.7e18 < t < 1.9e18 for t in ts))


class FakeCam:
    def __init__(self, data=None, exc=None, locked=False):
        self.data, self.exc, self.locked, self.calls = data, exc, locked, 0

    def is_locked(self):
        return self.locked

    def lock_remaining(self):
        return 1800.0

    def get(self, path, **kw):
        self.calls += 1
        assert path == "System/diagnosedData" and kw.get("forbidden_is_auth") is True
        if self.exc:
            raise self.exc
        return self.data


class JobTests(unittest.TestCase):
    def job(self, cam, enabled=True, clock=None):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.pushed = []
        opts = {"diag_enabled": enabled, "diag_interval_h": 1, "loki_url": ""}
        t = [1_000_000.0]
        return diag_job.DiagJob(opts, cam, self.tmp.name, self.pushed.append, clock=lambda: t[0]), t

    def test_disabled_never_due(self):
        j, t = self.job(FakeCam(), enabled=False)
        t[0] += 10 * 86400
        self.assertFalse(j.due())

    def test_first_start_waits_a_full_interval(self):
        j, t = self.job(FakeCam())
        self.assertFalse(j.due())
        t[0] += 3599
        self.assertFalse(j.due())
        t[0] += 2
        self.assertTrue(j.due())

    def test_failure_backs_off_and_never_retries(self):
        for exc in (AuthError("HTTP 401 for x"), AuthError("HTTP 403 for x"), CameraError("HTTP 500 for x")):
            cam = FakeCam(exc=exc)
            j, t = self.job(cam)
            self.assertIsNone(j.run_safe())
            self.assertEqual(cam.calls, 1)
            st = diag.load_state(j.state_path)
            self.assertGreaterEqual(st["next_due"] - t[0], 35 * 60)
            self.assertFalse(j.due())

    def test_locked_camera_is_not_contacted(self):
        cam = FakeCam(locked=True)
        j, _ = self.job(cam)
        self.assertIsNone(j.run_safe())
        self.assertEqual(cam.calls, 0)

    def test_garbage_answer_is_a_soft_failure(self):
        j, t = self.job(FakeCam(data=b"<html>nope</html>"))
        self.assertIsNone(j.run_safe())
        self.assertGreaterEqual(diag.load_state(j.state_path)["next_due"] - t[0], 35 * 60)

    def test_success_pushes_metrics_and_stores_no_dump(self):
        j, t = self.job(FakeCam(data=make_dump().encode()))
        report = j.run_safe()
        self.assertIn("lines kept", report)
        self.assertFalse((Path(self.tmp.name) / "diag" / "raw").exists())   # the dump itself is not stored
        self.assertIn('hutor_cam_enc_lost_frame_total{camera="hutor",chn="0"} 13426', self.pushed[0])
        self.assertIn("hutor_cam_diag_fld_pairs", self.pushed[0])
        self.assertGreater(diag.load_state(j.state_path)["next_due"], t[0])
        self.assertNotIn("seen", diag.load_state(j.state_path))   # loki_url empty: nothing was sent, so nothing is "seen"


@unittest.skipUnless(SAMPLE.exists(), "no saved real dump")
class SampleTests(unittest.TestCase):
    def test_real_dump(self):
        d = diag.parse(SAMPLE.read_bytes().decode("utf-8", errors="replace"))
        self.assertGreater(d.seen, 20000)
        self.assertGreater(len(d.kept), 1000)
        self.assertLess(len(d.kept), d.seen // 2)
        self.assertEqual(sorted(d.enc_lost), ["0", "1", "2"])
        self.assertGreater(d.fld_starts, 0)
        self.assertEqual(diag.module_of("module_dsp"), "dsp")
        for must in ("module_bsp", "module_dsp", "module_isp", "module_syslog", "module_flash_log", "module_heop"):
            self.assertIn(must, d.blocks)
        self.assertTrue({r.module for r in d.kept} >= {"bsp", "dsp", "isp", "other"})
        _, info = diag.plan(d, {}, diag_job.LOKI_MAX_AGE_S, d.collect_epoch)
        self.assertGreater(info["new"], 0)
        st = {"seen": info["seen"], "boot": info["boot"], "last_uptime": d.anchor_up}
        _, info2 = diag.plan(d, st, diag_job.LOKI_MAX_AGE_S, d.collect_epoch + 3600)
        self.assertEqual(info2["new"], 0)


if __name__ == "__main__":
    unittest.main()
