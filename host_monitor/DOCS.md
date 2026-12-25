# Host Monitor

(Formerly "NVMe SMART", slug `nvme_smart`.)

Two read-only jobs in one add-on, both write to VictoriaMetrics only: NVMe SMART health (below) and per-add-on memory / swap / disk / network (section "Per-container metrics").

## NVMe SMART

`smart.py` reads the SMART health log of an NVMe drive every `interval_s` seconds (only `nvme log smart`, read-only) and pushes it to
VictoriaMetrics (`victoria_url`, `/api/v1/import/prometheus`). There are no labels; `source="host-monitor"` and `site="home"` are set by the
relabel rule 7 of VictoriaMetrics. Since 0.7.0 nothing is written to Home Assistant (no `sensor.nvme_smart_*`) or to Loki.

It was written to find out why an NVMe drive on a Raspberry Pi 5 is reset several times a day: the counters that matter are
`unsafe_shutdowns` and `power_cycles`, they grow with every reset of the drive.

### Metrics

| Metric | Type | Meaning |
|---|---|---|
| `host_monitor_nvme_unsafe_shutdowns_total` | counter | power losses / resets of the drive without a clean shutdown (the key counter) |
| `host_monitor_nvme_power_cycles_total` | counter | power cycles of the drive |
| `host_monitor_nvme_power_on_hours_total` | counter | hours the drive was powered on |
| `host_monitor_nvme_percentage_used` | gauge | wear, % of the rated endurance |
| `host_monitor_nvme_available_spare_percent` | gauge | spare cells left, % |
| `host_monitor_nvme_media_errors_total` | counter | unrecoverable media errors |
| `host_monitor_nvme_error_log_entries_total` | counter | entries in the error log of the drive |
| `host_monitor_nvme_critical_warning` | gauge | critical warning bit field (0 = none) |
| `host_monitor_nvme_data_written_bytes_total`, `..._data_read_bytes_total` | counter | bytes written / read (data units x 512000) |
| `host_monitor_nvme_host_write_commands_total`, `..._host_read_commands_total` | counter | commands issued by the host |
| `host_monitor_nvme_temperature_celsius` | gauge | composite temperature, °C |

## Logs

The add-on log has a line only for a problem: `ERROR` (the drive could not be read, the push failed) and `WARN` when `unsafe_shutdowns`
(or the error log) grew since the previous poll. Nothing is written on success.

## Per-container metrics

Added in 0.2.0 to answer "who ate the memory and who holds the swap" (Home Assistant itself only exposes memory and CPU percent per
add-on, sampled slowly). The add-on sees the host processes (`host_pid`) and the Docker container list (`docker_api`, read-only), sums
the processes per container every `metrics_sample_s` seconds and pushes the figures below to VictoriaMetrics every `metrics_interval_s`
seconds (`container="host"` = processes that are not in an add-on container). Until 0.5.0 the same data was also written to Loki as
logfmt lines (`source="host-monitor"`); since 0.6.0 it is not, and `mem_mb`, `rss_mb`, `swap_peak_mb`, `procs` are not exported any more.

### VictoriaMetrics

Pushed every interval to `victoria_url` (`/api/v1/import/prometheus`), one label `container=<container name>`:

| Metric | Type |
|---|---|
| `host_monitor_swap_bytes` | gauge |
| `host_monitor_memory_peak_bytes` | gauge |
| `host_monitor_memory_peak_since_start_bytes` | gauge |
| `host_monitor_disk_read_bytes_total`, `host_monitor_disk_write_bytes_total` | counter |
| `host_monitor_net_rx_bytes_total`, `host_monitor_net_tx_bytes_total` | counter |

The counters are sums of the per-interval deltas since the add-on start (use `rate()` / `increase()`). A value that is not readable is not pushed. Memory is the cgroup peak; swap includes compressed zswap pages. `source="host-monitor"` and `site="home"` come from the VM relabel rule (smart-home `instances/home/vm/relabel.yml`, rule 7): deploy the rule before the first start. 

Nothing is written into the host or the containers: the add-on only reads `/proc` and the cgroup files. Cost: one pass over the
process list every `metrics_sample_s` seconds (about 500 small reads). Set `metrics: false` to turn the whole part off.
Note: a container's counters come from a process of that container, so a container with no processes has no series.

## Options

| Option | Default | |
|---|---|---|
| `device` | `/dev/nvme0` | NVMe controller to read |
| `interval_s` | `300` | seconds between two polls (30 to 86400) |
| `loki_url` | `http://896c87a1-alloy-logs:3500/loki/api/v1/push` | Not used since 0.7.0 (kept so that saved options stay valid) |
| `victoria_url` | `http://1bd4a9fb-victoria-metrics:8428` | Base URL of VictoriaMetrics; empty = no VictoriaMetrics |
| `metrics` | `true` | per-container metrics on/off |
| `metrics_interval_s` | `60` | seconds between two lines per container (10 to 3600) |
| `metrics_sample_s` | `10` | seconds between two samples of the process list, used for the peaks (2 to 300) |

## Installation

1. Add the repository, install the add-on.
2. **Turn off "Protection mode"** on the add-on's Info tab (the add-on needs `SYS_ADMIN` and `SYS_RAWIO` to send the SMART request to
   the drive, `SYS_PTRACE` + `host_pid` + `docker_api` to read the other containers; the drive access is only `/dev/nvme0`).
3. Start it. The SMART metrics appear in VictoriaMetrics after the first poll, the per-container ones after the first interval.
