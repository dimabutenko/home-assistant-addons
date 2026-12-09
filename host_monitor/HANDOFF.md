# Host Monitor - handoff

## Status (2026-12-09, version 0.2.0)
- Renamed from `nvme_smart` (NVMe SMART). Entity ids `sensor.nvme_smart_*` and the Loki stream `job="nvme-smart"` kept on purpose (dashboards, history).
- New in 0.2.0: `collector.py`, per-container memory / swap / peaks / disk / network to Loki (`job="host-monitor"`).

## Why the privileges (rule: record the reason)
- `SYS_ADMIN`, `SYS_RAWIO`, `devices: /dev/nvme0`, `apparmor: false`: send the SMART request to the drive (unchanged from 0.1.0). `apparmor: false` is also what
  lets the collector read other containers' cgroup files through `/proc/<pid>/root`: with the default profile that read was denied in the dry run.
- `host_pid`: see the processes of all containers to sum memory, swap and I/O per container.
- `docker_api` (read-only socket): container id -> add-on name, nothing else is called.
- `SYS_PTRACE`: `/proc/<pid>/io` and `/proc/<pid>/root` of other processes need it.
- The add-on only reads. It never writes to the host, the containers, or Docker.

## Verified / not verified
- Verified (2026-12-09): the collector was run as a dry run (`--once --dry`, stdout instead of Loki) in a throwaway `alpine:3.20` container with
  `--pid host --cap-add SYS_PTRACE --cap-add SYS_ADMIN --cap-add SYS_RAWIO --security-opt apparmor=unconfined` and the Docker socket on the Home host:
  all 30 containers listed, swap of Frigate (836 MB) and Music Assistant (266 MB) matched the cgroup values read with `docker exec`.
- NOT verified: the real add-on image (Dockerfile build, `host_pid`/`docker_api` keys accepted by the Supervisor, protection mode off), the Loki push
  from the collector (dry run only), disk and network deltas over a full interval (0 in the 20 s dry run), CPU cost of the sampling over days.
- Dependency decision: `python3` from the pinned Alpine 3.20 repo, standard library only, no pip packages.

## Next step
Install on Home (add the repository, install `host_monitor`, protection mode off, start), check `{job="host-monitor"}` in Loki, then uninstall the old
`nvme_smart` add-on. After that the Grafana dashboard "Система · Производительность" (smart-home repo) can get its per-add-on swap / peak panels.
