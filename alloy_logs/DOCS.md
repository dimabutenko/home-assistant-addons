# Alloy Logs

Runs [Grafana Alloy](https://grafana.com/docs/alloy/latest/) v1.23.0 as the log shipper of the Home Assistant host. It replaces the Promtail add-on (Promtail is end of life, the last release is 3.5.8).

The add-on contains no pipeline. It runs every `*.alloy` file of the config folder (default HA `/config/alloy/`, seen inside as `/homeassistant/alloy`). The files of this installation are kept in the smart-home repository, `instances/home/logs/alloy/`:

| File | What it does |
|---|---|
| `00-write.alloy` | `loki.write` to `LOKI_URL` |
| `10-journal.alloy` | reads the host journal (`JOURNAL_PATH`) |
| `20-journal-pipeline.alloy` | masks secrets, sets the labels `site/device/source/service_name` |
| `30-syslog.alloy` | listens on TCP 1514 (syslog-ng forwards there), sets `device`/`site` by sender |
| `40-push.alloy` | HTTP Loki push input on port 3500 for SMHUB, Host Monitor and the camera add-on (`producer`/`name` labels in, final labels out, secrets masked) |

## Options

| Option | Default | Meaning |
|---|---|---|
| `loki_url` | `http://71dadad1-grafana-loki:3100/loki/api/v1/push` | Loki push URL, passed to the files as the environment variable `LOKI_URL` |
| `config_dir` | `/homeassistant/alloy` | folder with the `*.alloy` files |
| `log_level` | `info` | Alloy log level (written as an extra `logging` block; do not put one in your files) |

## What it reads / writes

- Reads the host journal (`journald: true`) and the config folder (read-only). Receives syslog on TCP 1514 inside the add-on network (not published). Port 3500 (push input) is published on the HA host.
- Writes only to Loki. Position of the journal reader: `/data/alloy`.
- Debug UI and health: port 12345 inside the add-on network (the watchdog uses `/-/ready`).

## Pipeline graph

The page "Pipeline graph" (button at the bottom right of the Alloy UI, path `/pipeline/`) draws the files of `config_dir`: the components and the references between them, coloured on the left by the health Alloy reports. Click a `loki.process` to see its stages from top to bottom in the order they run; a `stage.match` is a frame around its nested stages. A click on a box shows the comment above it and its source text. The page only reads. A banner appears when the files changed after the add-on started (Alloy still runs the previous version).

## syslog-ng

syslog-ng must forward to this add-on's host name instead of the Promtail one (`syslog("<host>" transport("tcp") port("1514"))`). The host name is shown on the add-on's Info page.

## Troubleshooting

- `ERROR: no *.alloy files`: copy the files to the HA config folder `alloy/`.
- `the Alloy config is not valid`: the add-on log shows the line; check with `alloy validate` locally (`python -m unittest tests.test_alloy_configs` in the smart-home repository).
- Two shippers at once (Promtail and this add-on) write every journal line twice: stop one of them.
