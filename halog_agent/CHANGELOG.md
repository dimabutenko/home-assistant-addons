# Changelog

## 0.1.1

- Runs the image `ghcr.io/dimabutenko/halog-agent:0.1.1`: fixes per-day counts, Markdown rendering of Tracking fields and crowded hypothesis lists. The two path options added earlier had no effect (the image sets `ISSUES_PATH` and `LOG_CHECKPOINT_PATH` itself and an environment variable wins over `options.json`), so the add-on now sets both through `environment:` to `/config/...`; the options stay in the schema but are unused.

## 0.1.0

- First release: runs the prebuilt image `ghcr.io/dimabutenko/halog-agent:0.1.0` (built from `dimabutenko/my-agents`, `HaLogAgent.Meai`).
- Options: Ollama, Loki, VictoriaMetrics, schedule, ticket stores (file, Vikunja).
- Maps `addon_config` (read-write, `topology.md` and `probes.json`) and `homeassistant_config` (read-only).
