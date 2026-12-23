# Changelog

## 0.3.0

- Loki streams use the final label scheme of the smart-home repo (docs/log-labels.md): `site="home"`, `device="ha-host"`, `source="host-monitor"` (per-container lines, `service_name` = container name) or `source="nvme-smart"` (SMART line, `service_name="nvme-smart"`). The labels `job`, `host` and `container` are no longer sent (breaking for queries on the old labels; old lines are migrated in Loki separately).

## 0.2.3

- Loki streams (`job="host-monitor"` and `job="nvme-smart"`) carry the labels `site="home"`, `device="ha-host"`, `source="exporter"` (label scheme of the smart-home repo, docs/log-labels.md). Old labels are unchanged.

## 0.2.2

- Fix: the NVMe poll failed with "did not return JSON" since the nvme-cli update (0.2.1 base image): the deprecation warning on stderr was mixed into the JSON. stderr is now read separately, and `nvme log smart` is used with a fallback to the old `nvme smart-log`.

## 0.2.1

- Base image alpine 3.20 -> 3.25 (3.20 is end of life). No change to the collector, options or privileges.

## 0.2.0
- Renamed from "NVMe SMART" (`nvme_smart`) to "Host Monitor" (`host_monitor`). The `sensor.nvme_smart_*` entities and the `job="nvme-smart"` Loki stream are unchanged.
- New: per-container metrics (`collector.py`): memory, swap, peaks inside the interval and since start, process count and biggest process, disk read/write and
  network per add-on container, as one logfmt line per container to Loki (`job="host-monitor"`). Needs `host_pid`, `docker_api` and `SYS_PTRACE`.
  Options `metrics`, `metrics_interval_s`, `metrics_sample_s`.

## 0.1.0
- First version: reads the NVMe SMART log every `interval_s` seconds (default 300), creates `sensor.nvme_smart_*` in Home Assistant and writes
  one logfmt line per poll to Loki (`job="nvme-smart"`); logs a `WARN` when the unsafe-shutdown counter or the error log of the drive grew.
