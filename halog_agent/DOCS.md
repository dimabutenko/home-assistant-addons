# HA Log Agent

A background service without a web UI or ports. At start it analyzes the logs since its last checkpoint, then once a day at `agent_schedule_daily_at` (UTC). If Ollama is not reachable (your PC is off) it checks again every `agent_retry_minutes` and runs as soon as Ollama answers.

Pipeline: Loki logs -> Ollama groups them into incidents -> for each incident the model investigates the cause with VictoriaMetrics metrics and log search -> tickets in the ticket store.

The add-on uses the Home Assistant API (`homeassistant_api`) to read the device list (`POST /api/template`); it maps metrics to devices and add-ons. Without it, causes are investigated with log search only.

## Setup
1. Install the Loki and VictoriaMetrics add-ons of this repository (the default URLs point to them).
2. Set `ollama_url` (for example `http://192.168.100.1:11434`) and make sure Ollama listens on the LAN and the model is pulled.
3. Start the add-on and read its log.

## Options
| Option | Default | Meaning |
|---|---|---|
| `ollama_url` | empty | Ollama on your PC. Empty: the agent only waits. |
| `ollama_model` | `qwen3.5:27b` | Model used for grouping. |
| `loki_url` | `http://71dadad1-grafana-loki:3100` | Loki base address. |
| `loki_query` | lines from every stream that look like problems; audit, the polled camera and the agent's own log are left out | LogQL query that selects the lines to analyse (`LOKI_QUERY`). Use the labels `site`, `device`, `service_name`; the level is `detected_level`. Keep the agent's own log excluded. |
| `vm_url` | `http://1bd4a9fb-victoria-metrics:8428` | VictoriaMetrics address. |
| `agent_schedule_daily_at` | `03:00` | Daily run, `HH:mm`, UTC. |
| `agent_retry_minutes` | `60` | Retry interval while Ollama is unreachable (1-1440). |
| `agent_reviewer` | `off` | `on` adds a review pass over each ticket. |
| `otlp_metrics` | `false` | `true` sends run metrics (model tokens and call time, log and cluster counts, ticket outcomes) to `vm_url` over OTLP (`/opentelemetry/v1/metrics`). No log text is sent. |
| `agent_num_ctx` | `65536` | Ollama context size. |
| `log_initial_lookback_hours` | `168` | Hours of logs read on the first run, when there is no checkpoint (1..8760). Later runs continue from the checkpoint. |
| `ticket_stores` | `file` | `file`, `vikunja` or `vikunja,file` (first is primary). |
| `vikunja_url` | `http://896c87a1-vikunja:8100` | Internal API listener of the Vikunja add-on. |
| `vikunja_token` | unset | Vikunja API token `tk_...` (only for the vikunja store). |
| `vikunja_project_id` | unset | Project that receives tickets (Inbox is usually `1`). |
| `issues_path` | `/config/issues.json` | Ticket file (file store). `/config` is the add-on config folder, visible to you. |
| `log_checkpoint_path` | `/config/log-checkpoint.json` | Loki read position. Delete it to read the last 7 days again. |

Each option becomes the environment variable of the same name in upper case.

## Vikunja
Create an API token in Vikunja (Settings -> API Tokens) with `tasks`: create, read_one, read_all, update and `projects`: read_one, read_all. Put it only into `vikunja_token`. The project must belong to the `homeassistant` user. The hostname `896c87a1-vikunja` is shown in the *Hostname* field of the Vikunja add-on page. One ticket is one task; a later run updates the same task.

## Folders
- `/config` (the add-on config folder, read-write): on the first start the agent copies `topology.md` (describes your installation). Edit it; an existing file is never overwritten. `topology.md.default` is rewritten at every start so you can compare.
- `/homeassistant` (read-only): `automations.yaml` and `scripts.yaml` are read to name automations related to a ticket.
- `/data`: private storage of the add-on; holds the Home Assistant options file. By default `issues.json` and `log-checkpoint.json` are kept in `/config` (see `issues_path`, `log_checkpoint_path`), so you can see them; set `/data/...` to keep them private.

## Tickets
A ticket has a title, a severity, a summary of the incident, the relevant log lines and the related automations. In the file store it is an entry of `/data/issues.json`.

## Privacy
The log digest is sent only to the Ollama URL you set. Nothing goes to any cloud service.

## Troubleshooting
- `[WAIT] Ollama is not reachable ...`: PC off, wrong `ollama_url` or Ollama not listening on the LAN.
- Image pull fails with an authorization error: the package `halog-agent` must be public in GitHub Packages.
- Loki or VictoriaMetrics errors: check the hostnames of those add-ons.
- No log lines are found after an update: check `loki_query`; an old query with `job=` or `app=` matches nothing since the Loki labels were migrated.
