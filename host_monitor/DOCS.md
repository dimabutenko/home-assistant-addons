# Host Monitor

(Formerly "NVMe SMART", slug `nvme_smart`. The sensors of the SMART part kept their names; the Loki labels changed in 0.3.0.)

Two read-only jobs in one add-on: NVMe SMART health (below) and per-add-on memory / swap / disk / network (section "Per-container metrics").

## NVMe SMART

Reads the SMART health log of an NVMe drive every few minutes and publishes it:

- as **sensors in Home Assistant** (with history), and
- as **one log line in Loki** per poll (`logfmt`, `source="nvme-smart"`), so the counters can be graphed in Grafana next to the kernel log.

It was written to find out why an NVMe drive on a Raspberry Pi 5 is reset several times a day: the counters that matter are
`unsafe_shutdowns` and `power_cycles`, they grow with every reset of the drive. The add-on only runs `nvme smart-log` (read-only).

## Sensors

All are created through the Home Assistant API (no MQTT needed), entity ids `sensor.nvme_smart_*`:

| Entity | Meaning |
|---|---|
| `unsafe_shutdowns` | power losses / resets of the drive without a clean shutdown (the key counter) |
| `power_cycles` | power cycles of the drive |
| `power_on_hours` | hours the drive was powered on |
| `percentage_used` | wear, % of the rated endurance |
| `available_spare` | spare cells left, % |
| `media_errors` | unrecoverable media errors |
| `error_log_entries` | entries in the error log of the drive |
| `critical_warning` | critical warning bit field (0 = none) |
| `data_written`, `data_read` | TB written / read |
| `temperature` | composite temperature, °C |

The sensors have no unique id (they are not in the entity registry): after a restart of Home Assistant they appear again within one
poll (5 minutes by default) and keep their history.

## Logs

Every poll writes one line to the add-on log and to Loki, e.g.

```
unsafe_shutdowns=1041 power_cycles=1135 power_on_hours=1318 percent_used=2 avail_spare=100 media_errors=0 err_log_entries=0 critical_warning=0 temp_c=40 data_written_tb=12.06 ...
```

When `unsafe_shutdowns` (or the error log) grew since the previous poll, a `WARN` line is written. In Grafana (Loki):

```
max_over_time({source="nvme-smart"} | logfmt | unwrap unsafe_shutdowns [5m])
{source="nvme-smart"} |= "WARN"
```

## Per-container metrics

Added in 0.2.0 to answer "who ate the memory and who holds the swap" (Home Assistant itself only exposes memory and CPU percent per
add-on, sampled slowly). The add-on sees the host processes (`host_pid`) and the Docker container list (`docker_api`, read-only), sums
the processes per container every `metrics_sample_s` seconds and writes one line per container to Loki every `metrics_interval_s`
seconds, stream `{source="host-monitor", service_name="<add-on container name>"}` (`service_name="host"` = processes that are not in an add-on container):

```
mem_mb=943 swap_mb=836 rss_mb=875 mem_peak_mb=943 swap_peak_mb=836 peak_since_start_mb=1355 procs=47 disk_read_mb=0 disk_write_mb=2 net_rx_kb=12 net_tx_kb=40
```

| Field | Meaning |
|---|---|
| `mem_mb`, `swap_mb` | the container's own cgroup counters (`memory.current` includes the page cache; `swap_mb` is the swap the container holds, compressed zswap pages included), -1 if not readable |
| `rss_mb` | sum of the RSS of its processes (shared pages counted once per process, so it can exceed the cgroup value) |
| `mem_peak_mb`, `swap_peak_mb` | the highest value at any sample inside the interval (catches spikes shorter than the poll interval of other tools) |
| `peak_since_start_mb` | the kernel's own high-water mark of the container (`memory.peak`) since it was started |
| `procs` | number of processes |
| `disk_read_mb`, `disk_write_mb` | bytes the container's processes read from / wrote to block devices during the interval |
| `net_rx_kb`, `net_tx_kb` | traffic of the container network namespace during the interval (absent for host-network containers) |

Grafana (Loki), one series per add-on:

```
max by (service_name) (max_over_time({source="host-monitor"} | logfmt | unwrap swap_mb [1m]))
max by (service_name) (max_over_time({source="host-monitor"} | logfmt | unwrap mem_peak_mb [1m]))
```

### VictoriaMetrics (since 0.5.0)

The figures the Grafana panels use are also pushed every interval to VictoriaMetrics (`victoria_url`, `/api/v1/import/prometheus`), one label `container=<container name>` (same value as Loki `service_name`; `host` = processes outside add-on containers):

| Metric | Type | From |
|---|---|---|
| `host_monitor_swap_bytes` | gauge | `swap_mb` |
| `host_monitor_memory_peak_bytes` | gauge | `mem_peak_mb` |
| `host_monitor_memory_peak_since_start_bytes` | gauge | `peak_since_start_mb` |
| `host_monitor_disk_read_bytes_total`, `host_monitor_disk_write_bytes_total` | counter | `disk_read_mb`, `disk_write_mb` |
| `host_monitor_net_rx_bytes_total`, `host_monitor_net_tx_bytes_total` | counter | `net_rx_kb`, `net_tx_kb` (not for host-network containers) |

The counters are sums of the per-interval deltas since the add-on start (use `rate()` / `increase()`). A value that is not readable (-1 in Loki) is not pushed. `source="host-monitor"` and `site="home"` come from the VM relabel rule (smart-home `instances/home/vm/relabel.yml`, rule 7): deploy the rule before the first start. The biggest process (`top_proc`, `top_mb`) is no longer collected.

Nothing is written into the host or the containers: the add-on only reads `/proc` and the cgroup files. Cost: one pass over the
process list every `metrics_sample_s` seconds (about 500 small reads). Set `metrics: false` to turn the whole part off.
Note: a container's counters come from a process of that container, so a container with no processes has no line.

## Options

| Option | Default | |
|---|---|---|
| `device` | `/dev/nvme0` | NVMe controller to read |
| `interval_s` | `300` | seconds between two polls (30 to 86400) |
| `loki_url` | `http://896c87a1-alloy-logs:3500/loki/api/v1/push` | Push URL of the Alloy add-on (`40-push.alloy` masks secrets and sets the labels); empty = no Loki (the per-container lines go nowhere then) |
| `victoria_url` | `http://1bd4a9fb-victoria-metrics:8428` | Base URL of VictoriaMetrics; empty = no VictoriaMetrics |
| `metrics` | `true` | per-container metrics on/off |
| `metrics_interval_s` | `60` | seconds between two lines per container (10 to 3600) |
| `metrics_sample_s` | `10` | seconds between two samples of the process list, used for the peaks (2 to 300) |

## Installation

1. Add the repository, install the add-on.
2. **Turn off "Protection mode"** on the add-on's Info tab (the add-on needs `SYS_ADMIN` and `SYS_RAWIO` to send the SMART request to
   the drive, `SYS_PTRACE` + `host_pid` + `docker_api` to read the other containers; the drive access is only `/dev/nvme0`).
3. Replacing the old "NVMe SMART" add-on (`nvme_smart`): install this one, start it, then uninstall the old one (both write the same sensors,
   so nothing is lost; the history stays because the entity ids did not change).
4. Start it. The sensors appear after the first poll, the per-container lines after the first interval.
