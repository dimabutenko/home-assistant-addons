---
paths:
  - "twinkly_garland/**"
---
# twinkly_garland (Python 3.12, FastAPI, numpy; image built by `build-twinkly.yml`, aarch64)
- Code in `app/`, tests in `tests/` (plain scripts, no pytest). Run from `twinkly_garland/`: every `python tests/test_*.py` and `tests/edge_cases.py`. They need neither Home Assistant nor a garland; `DATA_DIR` is a temp dir.
- Golden frames (`tests/golden/`) must stay byte-identical unless a change is meant to alter frames; say so in the changelog if they change.
- The formula engine is numpy-only. Sensor settings live in the bindings of the saved effects (`app/sensors.py`).
- Persistent files in `/data` (`settings.json`, `wizard.json`, `palettes.json`) need a migration that is safe to repeat and keeps a backup.
- This add-on has a long CHANGELOG and a `HANDOFF.md`, no `ARCHITECTURE.md`; do not invent one unless the task asks.
