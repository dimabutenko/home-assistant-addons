# Changelog

## 0.2.16

- Image `0.2.16`: asks before reopening a ticket closed as `fixed`; does not reopen closed planned maintenance for another planned event; the cause step sees add-on stops, router and host reboots and device reset reasons; no new ticket for an incident these fully explain. No new options.

## 0.2.15

- Image `0.2.15`: fails a run when Ollama holds the model on the CPU; notifies Home Assistant after 48 hours without a successful run; updates the kept ticket instead of a merged one; reopens a ticket closed without a fix only when its finding calls for it; skips new noise or unknown-cause incidents made of chronic background lines; triage and the cause step see restarts, updates and owner actions. No new options.

## 0.2.14

- Image `0.2.14`: fills labels, start and end dates and progress of Vikunja tasks, also of tickets created or closed by somebody else. No new options.

## 0.2.13

- Image `0.2.13`: reads the `## Resolution` section of a ticket; before creating a new ticket searches all tickets, closed ones too, and a match reopens a closed one; does not merge two tickets when one is only a consequence of the other. No new options.

## 0.2.12

- Image `0.2.12`: reads container metrics by the `service_name` label of VictoriaMetrics; finds duplicate tickets by asking the model which older tickets could be the same problem (one request per open ticket in every run, plus the checks); the ticket that stays after a merge is triaged again. No new options; an existing checkpoint is kept.

## 0.2.11

- Image `0.2.11`: reads the current Loki labels (`site`, `device`, `service_name`; `source` is gone); every log line starts with `[INFO]`, `[WARN]` or `[ERROR]`; every written ticket is triaged and gets a `## Triage` section with its severity; a request that got no HTTP response is retried; old tickets that name a component by its container still match it.
- The default `loki_query` changed. An option you saved is not touched: a query with `source=` matches nothing now. A changed query needs a new `log_checkpoint_path`.

## 0.2.10

- Image `0.2.10`: the cause of each incident is now investigated by the model itself: it reads VictoriaMetrics metrics and searches the logs, and the result is checked. A ticket shows a confirmed cause, an unverified hypothesis or "Not established". `probes.json` is no longer used (your copy stays and is ignored). The run metrics `halog.cause_support` and `halog.second_judge.lines` are gone. A run takes longer. No new options; an existing checkpoint is kept.
- New permission `homeassistant_api`: the agent reads the device list from Home Assistant to know which metrics belong to which device. If that fails, causes are investigated with log search only.

## 0.2.9

- Image `0.2.9`: every run ends with a duplicate-merge step (open tickets that describe one incident become one; the newer is closed with a note "Merged into ..."); a ticket update adds evidence instead of replacing it; a report that reuses a known fingerprint for another event is filed as its own ticket; a new ticket whose title no cited line backs is skipped. No new options; an existing checkpoint is kept.

## 0.2.8

- Image `0.2.8`: a new ticket with an unknown cause and one quote is skipped; a network cause needs a second judge call; short hex tokens no longer split one message into many clusters; a borderline pair of same-incident tickets is decided by the model. New option `otlp_metrics` (default `false`): `true` sends run metrics to `vm_url` over OTLP. An existing checkpoint is kept.

## 0.2.7

- Image `0.2.7`: when a run fails with no workflow result, the `[ERROR]` line lists the workflow events instead of a bare message, so the cause becomes visible. No new options; an existing checkpoint is kept.

## 0.2.6

- Image `0.2.6`: an incident that the model leaves out of the cause check is asked again; with no verdict its cause becomes `unknown` (before, it kept the unchecked cause). No new options; an existing checkpoint is kept.

## 0.2.5

- Image `0.2.5`: a cause with no supporting log line becomes `unknown` even when metric facts (such as "no data" gaps) were cited for it; the run log shows how many lines the model picked per incident; a workflow crash now reports its real error. No new options; an existing checkpoint is kept.

## 0.2.4

- Image `0.2.4`: stops cleanly on SIGTERM (exit 0); before, the Supervisor saw exit 143 and left the add-on in state "error" after a stop or restart.

## 0.2.3

- Image `0.2.3`: a cause must be shown by a log line. The words of the cause are searched in Loki around the incident, the model picks the supporting lines by number, and the picked lines become verified evidence; with no supporting line the cause becomes `unknown`. No new options; an existing checkpoint is kept.

## 0.2.2

- Image `0.2.2`: a tunnel, VPN or router is named as a cause only with a log line about it (a metric alone is not enough); incidents with no verified log evidence are no longer tickets; a `noise_candidate` becomes a ticket only after 3 days; tasks in the Vikunja trash are ignored (no more 404 on update). The default of `loki_query` now excludes `site="alloy-test"`; an existing value of the option is kept, so add the exclusion yourself if you want it (a changed selector needs a new checkpoint path and `log_initial_lookback_hours`).

## 0.2.1

- Image `0.2.1`: a ticket keeps its original title when it is updated, and the agent merges an incident into an existing ticket only when at least two evidence phrases unique to that ticket match (and a component is shared). Before, unrelated incidents (for example a DNS outage and a tunnel outage) could end up in one ticket under a drifting title. No new options; an existing checkpoint is kept. Tickets made by 0.2.0 keep their old titles.

## 0.2.0

- Image `0.2.0` (must be published before this version is installed): the agent reads the final Loki label scheme (`site`, `device`, `source`, `service_name`; the labels `job`, `app`, `syslog_identifier`, `container_name`, `unit`, `host`, `module` are gone, see `docs/log-labels.md` of the smart-home repository).
- New option `loki_query` (becomes `LOKI_QUERY`): the LogQL query that selects the lines to analyse. Default: journal, container, syslog and SMHUB lines (`source=~"journal|container|syslog|file"`) that look like problems, without `audit` and the agent's own log. The option must not be empty. Install this version only after the Loki migration (cutover) has run: before it, the new default selects only the transitional streams.
- Tickets created before this version keep their old `job`/`app` selectors; the image translates them when it re-runs a stored query.

## 0.1.9

- Image `0.1.9`: when a burst of log lines is too big for the model even in the shortest range (15 minutes), the run no longer stops with "cannot be split further"; it keeps the most important clusters (errors first, then the most frequent) and logs how many were kept. No new options; an existing checkpoint is kept.

## 0.1.8

- Image `0.1.8`: a long first lookback (for example 30 days) no longer fails with "cannot be split further to fit the model context" when one busy stretch is too large for the model; the log range is now split down to 15 minutes instead of a fixed 6 levels. No new options; an existing checkpoint is kept.

## 0.1.7

- Image `0.1.7` (same code as 0.1.6): new option `log_initial_lookback_hours` (default 168) sets how far back the first run reads logs.

## 0.1.6

- Image `0.1.6`: the agent no longer reads its own add-on log (its `[TICKET]` lines appeared as incident events); the Daily counts of a ticket are labelled with the day they count (they were shifted by one day); Last seen follows the end of the incident; a timeline entry that repeats earlier words on another day is dropped; the entity list drops bare names that are not entity ids. The image no longer pins `AGENT_MODE`, `AGENT_NUM_CTX`, `AGENT_SCHEDULE_DAILY_AT`, `AGENT_RETRY_MINUTES`, `AGENT_CONFIG_DIR` and `HA_SNAPSHOT_DIR`, so the options `agent_schedule_daily_at`, `agent_retry_minutes` and `agent_num_ctx` now take effect. No new options.

## 0.1.5

- Image `0.1.5`: timeline and occurrence duplicates are collapsed, quotes are kept apart and repeated quotes are dropped from notes, affected entities are verified. No new options.

## 0.1.4

- Image `0.1.4`: Vikunja requests that fail for a passing reason are retried; repeated investigation notes are collapsed. No new options.

## 0.1.3

- Image `0.1.3`: tickets read back from a tracker (Vikunja) are unescaped from Markdown and a collapsed Tracking block is split again. No new options.

## 0.1.2

- Runs the image `ghcr.io/dimabutenko/halog-agent:0.1.2`: the image no longer pins `ISSUES_PATH` and `LOG_CHECKPOINT_PATH`, so the options `issues_path` and `log_checkpoint_path` (default in `/config`) take effect; the temporary `environment:` workaround is removed.

## 0.1.1

- Image `0.1.1`: fixes per-day counts, Markdown rendering of Tracking fields and crowded hypothesis lists.

## 0.1.0

- First release: runs the prebuilt image `ghcr.io/dimabutenko/halog-agent:0.1.0` (built from `dimabutenko/my-agents`, `HaLogAgent.Meai`).
- Options: Ollama, Loki, VictoriaMetrics, schedule, ticket stores (file, Vikunja).
- Maps `addon_config` (read-write, `topology.md` and `probes.json`) and `homeassistant_config` (read-only).
