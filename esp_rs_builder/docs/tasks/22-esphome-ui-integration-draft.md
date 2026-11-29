# 22 — ESPHome-style UI: bring the frontend into the add-on (draft, concrete after task 21)

## Goal
The add-on serves the copied ESPHome Device Builder front end (look, layout, navigation) instead of the current single-page builder, running under Home Assistant ingress with relative URLs, with our own product name and licence/NOTICE compliance. At the end of this task the shell works (loads, routes, themes) against a minimal backend; screens fill in with tasks 23-24.

## Scope (to be made concrete by task 21)
- Vendor or build the frontend as decided in task 21 (bundle or source + build stage), pinned version, licence files and `NOTICE` updated, own branding (name, icon) while keeping the layout.
- Make it ingress-safe: no absolute `/` URLs, WebSocket URL derived from the page location, base path handling for client-side routes.
- Serve it from `builder-server` (`static_files`), keep the peer guard and the body limits.
- The old UI (`ui/`) stays reachable under a fallback path until parity is reached, then is removed in task 24; the CodeMirror editor and the secrets dialog logic move over only if the copied frontend lacks an equivalent.
- Docs: `ARCHITECTURE.md`, README, `CHANGELOG.md`, version bump (minor).

## Constraints
- Single source of truth stays `schemas/` (components, boards): the frontend's catalogue is fed from them via the backend, nothing hard-coded.
- No secrets in the frontend bundle or logs; Docker build must stay reproducible (pinned versions); any new build tool recorded in `HANDOFF.md`.

## Verification
- To be written after task 21: bundle/source builds, add-on starts, shell loads in headless Chrome under a path prefix (simulated ingress), CI path filter and Dockerfile COPY checked with `addon-check`. Real ingress cannot be tested here.

## Definition of Done
- Frontend served, branded, licence-compliant; docs/CHANGELOG/version; `00-index.md` + `HANDOFF.md` updated.
