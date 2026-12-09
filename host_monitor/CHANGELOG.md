# Changelog

## 0.2.0
- Renamed from "NVMe SMART" (`nvme_smart`) to "Host Monitor" (`host_monitor`). The `sensor.nvme_smart_*` entities and the `job="nvme-smart"` Loki stream are unchanged.
- New: per-container metrics (`collector.py`): memory, swap, peaks inside the interval and since start, process count and biggest process, disk read/write and
  network per add-on container, as one logfmt line per container to Loki (`job="host-monitor"`). Needs `host_pid`, `docker_api` and `SYS_PTRACE`.
  Options `metrics`, `metrics_interval_s`, `metrics_sample_s`.

## 0.1.0
- First version: reads the NVMe SMART log every `interval_s` seconds (default 300), creates `sensor.nvme_smart_*` in Home Assistant and writes
  one logfmt line per poll to Loki (`job="nvme-smart"`); logs a `WARN` when the unsafe-shutdown counter or the error log of the drive grew.
