# Add-on reference (state at 2026-12-22)

| Folder | Kind | Checks (run from the folder) | CI |
|---|---|---|---|
| `twinkly_garland` | Python 3.12 FastAPI + numpy, ingress 8099 + internal API listener 8100, aarch64, `image: ghcr.io/dimabutenko/ha-addon-twinkly` | `python tests/test_channels.py`, `tests/test_golden.py`, `tests/test_live.py`, `tests/test_theme.py`, `tests/edge_cases.py` | `build-twinkly.yml` |
| `calibre_web_automated` | wrapper of an upstream image, `privileged`, `map: media` | none | `build.yml` (single arch, ghcr) |
| `host_monitor` (was `nvme_smart`) | shell (`run.sh`) + Python (`collector.py`), `privileged` + `devices`, `host_pid`, `docker_api` | none | none |
| `part_db` | upstream wrapper (`ha-entrypoint.sh`, `ha-ingress.conf`) | none | none |
| `esp_rs_builder` | Rust workspace + firmware, ingress 8099, version 0.19.0 (in development) | PowerShell, from the folder: `cargo test --workspace` | `build-esp-rs-builder.yml` |
| `koinsight`, `dzen_analytics`, `samba-v1` | config-only / minimal | none | none |
| `jobhunt` | prebuilt core image (`ghcr.io/dimabutenko/jobhunt`, amd64 + aarch64), ingress 8080, no Dockerfile | none here (tests run in the core repository `dimabutenko/job-hunt`) | in the core repository (`publish-image.yml`, `v*` tag) |
| `zigbee2mqtt_hutor` | wrapper of `koenkk/zigbee2mqtt:2.14.4` (Dockerfile, `run.sh`, `prestart.py`), aarch64, no ingress, `boot: manual` | `python tests/test_prestart.py` (needs PyYAML and sh) | none (builds on the host) |
| `hutor_camera_metrics` | Python 3 (numpy, Pillow from apk) on alpine 3.25, read-only camera -> VictoriaMetrics, no ingress | `python tests/test_metrics.py` (numpy and Pillow) | none (builds on the host) |
| `mail_alias_audit` | Python 3 (Google API libs in a venv) on alpine 3.25, read-only Gmail headers -> VictoriaMetrics, no ingress | `python tests/test_mail.py` (no network, no Google libs) | none (builds on the host) |
| `vikunja` | upstream source built in the Dockerfile (node + Go) behind nginx with a Python sign-in helper (`ha_users.py`) on alpine 3.22, ingress 8099, aarch64 only, `image: ghcr.io/dimabutenko/ha-addon-vikunja` | `python tests/test_addon.py` (PyYAML, Pillow, sh; node and nginx optional; no Docker, no network) | `build-vikunja.yml` (native arm64 runner only since 0.2.1; first run green 2026-12-22) |
| `halog_agent` | prebuilt .NET image (`ghcr.io/dimabutenko/halog-agent`, aarch64), no Dockerfile, no ingress, no ports; Loki + VictoriaMetrics + Ollama -> tickets (file / Vikunja); built in `dimabutenko/my-agents` | `python tests/test_addon.py` (PyYAML, Pillow; offline) | none here (image built elsewhere) |
| `alloy_logs` | Grafana Alloy v1.23.0, own patched build from this repo's release (sha256 pinned) on debian 12.15-slim, runs the `*.alloy` files of its own config folder (`app_config:rw`; smart-home repo `instances/home/logs/alloy/`), `journald: true`, ports 3500 and 5514/udp, aarch64 only | `python tests/test_addon.py` (PyYAML, Pillow; offline); `go vet ./... && go test ./...` in `backend/`; `npm ci && npm test && npm run build` in `web/`; the configs are tested in smart-home `tests/test_alloy_configs.py` (needs Alloy) | `build-alloy.yml` (only the Alloy binary; the image builds on the host) |
| `avent_local` | Python 3 (tinytuya, paho-mqtt) + Go RTSP server on alpine 3.25, `host_network`, MQTT discovery, ingress sign-in page, aarch64 + amd64 | `python tests/test_addon.py` (paho-mqtt, tinytuya, aiohttp, cryptography, PyYAML); `go vet ./ && go test ./` in `rtsp/` | none (builds on the host) |

Notes
- `cargo` is missing from the Git Bash PATH here; use PowerShell with `%USERPROFILE%\.cargo\bin`.
- `dzen_analytics`, `koinsight` have no Dockerfile (upstream images). Every add-on has `README.md` (short intro), `DOCS.md`, `icon.png`, `logo.png`.
- Keep this table current when an add-on or a CI workflow is added.
