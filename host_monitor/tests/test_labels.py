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
