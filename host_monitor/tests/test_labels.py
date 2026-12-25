"""Label-set tests for the Loki streams of host_monitor (raw input labels producer/name; Alloy 40-push.alloy sets the final scheme)."""
import os
import re
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
os.environ.setdefault("HM_LOKI", "")
import collector  # noqa: E402  (module level only reads optional /data/options.json)


class CollectorLabels(unittest.TestCase):
    def test_container_streams(self):
        lines = [("addon_grafana-loki", "mem_mb=1"), ("host", "mem_mb=2")]
        streams = collector.loki_streams(lines, "1700000000000000000")
        self.assertEqual(len(streams), 2)
        for s, (name, text) in zip(streams, lines):
            self.assertEqual(s["stream"], {"producer": "host-monitor", "name": name})
            self.assertEqual(s["values"], [["1700000000000000000", text]])


class VictoriaMetricsText(unittest.TestCase):
    def test_samples_and_text(self):
        d = {"cg_swap": 100, "swap": 7, "cg_peak": 5000}
        tot = {"rd": 10, "wr": 20, "rx": 30, "tx": 40}
        s = collector.vm_samples("app_ccab4aaf_frigate", d, {"mem": 4000}, tot)
        self.assertEqual([m for m, _, _ in s], [
            "host_monitor_swap_bytes", "host_monitor_memory_peak_bytes", "host_monitor_memory_peak_since_start_bytes",
            "host_monitor_disk_read_bytes_total", "host_monitor_disk_write_bytes_total",
            "host_monitor_net_rx_bytes_total", "host_monitor_net_tx_bytes_total"])
        txt = collector.prometheus_text(s, 1700000000000)
        self.assertIn('host_monitor_swap_bytes{container="app_ccab4aaf_frigate"} 100 1700000000000\n', txt)
        for line in txt.splitlines():  # only the container label: no job/instance/source/site
            self.assertRegex(line, r'^host_monitor_[a-z_]+\{container="[^"]+"\} \d+ \d+$')

    def test_unreadable_and_host_network_left_out(self):
        d = {"cg_swap": None, "swap": 2, "cg_peak": None}
        s = collector.vm_samples("homeassistant", d, {"mem": 0}, {"rd": 0, "wr": 0})
        self.assertEqual([m for m, _, _ in s], ["host_monitor_swap_bytes", "host_monitor_disk_read_bytes_total",
                                                "host_monitor_disk_write_bytes_total"])
        self.assertEqual(s[0][2], 2048)

    def test_label_escape(self):
        self.assertEqual(collector.prometheus_text([("m", 'a"b\\c', 1)], 5), 'm{container="a\\"b\\\\c"} 1 5\n')


class NvmeLabels(unittest.TestCase):
    def test_run_sh_stream_labels(self):
        # jq is not needed: the label object is a literal in run.sh
        src = (HERE.parent / "run.sh").read_text(encoding="utf-8")
        m = re.search(r"stream: \{([^}]*)\}", src)
        self.assertIsNotNone(m)
        labels = dict(re.findall(r'(\w+): "([^"]*)"', m.group(1)))
        self.assertEqual(labels, {"producer": "nvme-smart"})


if __name__ == "__main__":
    unittest.main()
