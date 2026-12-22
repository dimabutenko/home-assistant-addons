# Changelog

## 0.1.0

- First release: runs the prebuilt image `ghcr.io/dimabutenko/halog-agent:0.1.0` (built from `dimabutenko/my-agents`, `HaLogAgent.Meai`).
- Options: Ollama, Loki, VictoriaMetrics, schedule, ticket stores (file, Vikunja).
- Options `issues_path` and `log_checkpoint_path` (default in `/config`, so the files are visible and editable by the owner; set `/data/...` for the old private location).
- Maps `addon_config` (read-write, `topology.md` and `probes.json`) and `homeassistant_config` (read-only).
