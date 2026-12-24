# 03 — Packaging and release 0.3.0
**Goal:** the add-on serves `/pipeline/`.
**Scope:** `Dockerfile`, `run.sh`, `nginx.conf`, `config.yaml`, `CHANGELOG.md`, `DOCS.md`, `tests/test_addon.py`.
**Constraints:** pinned build images; backend failure must not stop log collection; `map` stays read-only.
**Verification:** `python tests/test_addon.py`; `nginx -t` and a browser run through nginx; image build and HA check after the push.
**Definition of Done:** tests green, version 0.3.0; what did not run is listed in `HANDOFF.md`.
