"""Tests for smart.py: the VictoriaMetrics text of the NVMe SMART log and the growth warnings."""
import io
import contextlib
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import smart  # noqa: E402

RAW = {"critical_warning": 0, "temperature": 325, "avail_spare": 100, "percent_used": 2, "data_units_read": 4045000,
       "data_units_written": 27734000, "host_read_commands": 98836857, "host_write_commands": 883251875,
       "controller_busy_time": 10820, "power_cycles": 1141, "power_on_hours": 2023, "unsafe_shutdowns": 1041,
       "media_errors": 0, "num_err_log_entries": 0}


class SmartText(unittest.TestCase):
    def test_values_units_and_names(self):
        s = dict(smart.samples(RAW))
        self.assertEqual(s["host_monitor_nvme_temperature_celsius"], 51)  # 325 K
        self.assertEqual(s["host_monitor_nvme_data_written_bytes_total"], 27734000 * 512000)
        self.assertEqual(s["host_monitor_nvme_unsafe_shutdowns_total"], 1041)
        self.assertEqual(s["host_monitor_nvme_host_write_commands_total"], 883251875)
        self.assertNotIn("busy", "".join(s))  # controller_busy_time is not exported

    def test_text_has_no_labels(self):
        txt = smart.prometheus_text(smart.samples(RAW), 1700000000000)
        self.assertEqual(len(txt.splitlines()), 13)
        for line in txt.splitlines():  # no labels at all: source/site come from the VM relabel rule 7
            self.assertRegex(line, r"^host_monitor_nvme_[a-z_]+ \d+ 1700000000000$")

    def test_missing_fields_are_zero(self):
        self.assertTrue(all(v == 0 for m, v in smart.samples({}) if "temperature" not in m))


class Growth(unittest.TestCase):
    def run_check(self, last, now):
        with tempfile.TemporaryDirectory() as t:
            smart.LAST_FILE = os.path.join(t, "last")
            if last:
                Path(smart.LAST_FILE).write_text(last)
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                smart.check_growth(now)
            return buf.getvalue(), Path(smart.LAST_FILE).read_text()

    def test_warns_on_unsafe_shutdown_growth(self):
        out, saved = self.run_check("1041 1141 0\n", dict(RAW, unsafe_shutdowns=1042, power_cycles=1142))
        self.assertIn("WARN: the drive lost power or was reset: unsafe_shutdowns 1041 -> 1042", out)
        self.assertEqual(saved.split(), ["1042", "1142", "0"])

    def test_quiet_when_unchanged_or_first_run(self):
        self.assertEqual(self.run_check("1041 1141 0\n", RAW)[0], "")
        self.assertEqual(self.run_check(None, RAW)[0], "")


if __name__ == "__main__":
    unittest.main()
