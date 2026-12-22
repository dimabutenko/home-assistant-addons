# Changelog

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
