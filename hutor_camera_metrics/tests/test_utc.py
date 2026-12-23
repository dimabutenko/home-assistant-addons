"""The camera clock moved from UTC+3 (Minsk) to UTC on 2026-12-24. Run from the add-on folder: python tests/test_utc.py
Every call passes tz_hours explicitly: the other test files set diag.TZ_HOURS = 3 for their old fixtures."""
import datetime as dt
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from camera_metrics import diag, diag_job, ssh_parse  # noqa: E402
from test_diag import COLLECT, make_dump  # noqa: E402

H3 = 3 * 3600
FUTURE_LINE = "2026-12-20 12:40:00 [DSP][LOG]<4>[IPVBC]<i.c><482>:link 2 disconnect arg 0x7f !!!"


def utc(*a):
    return dt.datetime(*a, tzinfo=dt.timezone.utc).timestamp()


class UtcCamera(unittest.TestCase):
    def test_old_zone_dump_is_read_with_the_old_zone(self):
        # the dump text is the UTC+3 fixture; the add-on (zone 0) runs at the real time COLLECT + 60 s
        d = diag.parse(make_dump(), tz_hours=0, now=COLLECT + 60)
        self.assertEqual(d.collect_epoch, COLLECT)

    def test_utc_dump_is_read_as_utc(self):
        d = diag.parse(make_dump(), tz_hours=0, now=COLLECT + H3 + 60)     # the same stamps, but the camera now prints UTC
        self.assertEqual(d.collect_epoch, COLLECT + H3)

    def test_without_now_nothing_is_guessed(self):
        self.assertEqual(diag.parse(make_dump(), tz_hours=0).collect_epoch, COLLECT + H3)

    def test_old_line_in_a_utc_dump_is_moved_back(self):
        d = diag.parse(make_dump(extra_dsp=[FUTURE_LINE]), tz_hours=0, now=COLLECT + H3 + 60)
        rec = next(r for r in d.kept if "link 2 disconnect" in r.text)
        self.assertEqual(rec.epoch, utc(2026, 12, 20, 9, 40, 0))

    def test_guess_stops_at_legacy_until(self):
        d = diag.parse(make_dump(), tz_hours=0, now=diag.LEGACY_UNTIL + 1)
        self.assertEqual(d.collect_epoch, COLLECT + H3)

    def test_lines_sent_with_the_old_zone_are_not_sent_again(self):
        old = diag.parse(make_dump(), tz_hours=3)
        out1, info1 = diag.plan(old, {}, diag_job.LOKI_MAX_AGE_S, COLLECT + 60)
        self.assertTrue(any(r.kind == "wall" for _, _, _, r in out1))
        st = {"seen": info1["seen"], "boot": info1["boot"]}
        now = COLLECT + H3 + 120
        again = diag.parse(make_dump(), tz_hours=0, now=now)
        out2, _ = diag.plan(again, st, diag_job.LOKI_MAX_AGE_S, now)
        self.assertEqual([r for _, _, _, r in out2 if r.kind == "wall"], [])
        out3, _ = diag.plan(diag.parse(make_dump(), tz_hours=0, now=now), {}, diag_job.LOKI_MAX_AGE_S, now)
        self.assertTrue(any(r.kind == "wall" for _, _, _, r in out3))      # control: without the state they would be new

    def test_getdateinfo(self):
        real = utc(2026, 12, 23, 12, 37, 40)
        with mock.patch.object(diag, "TZ_HOURS", 0):
            self.assertEqual(ssh_parse.parse_date(["Wed Dec 23 15:37:34 UTC 2026"], real), utc(2026, 12, 23, 12, 37, 34))  # old zone
            self.assertEqual(ssh_parse.parse_date(["Wed Dec 23 12:37:34 UTC 2026"], real), utc(2026, 12, 23, 12, 37, 34))  # UTC
            self.assertEqual(ssh_parse.parse_date(["Wed Dec 23 12:37:34 UTC 2026"]), utc(2026, 12, 23, 12, 37, 34))


if __name__ == "__main__":
    unittest.main()
