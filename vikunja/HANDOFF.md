# vikunja handoff

## Status (2026-12-22)
Task 01 (spike) DONE, verdict GO. Task 02 spec written, not started. No `config.yaml` yet.

## What ran / what did not
- Ran (native Windows, not in a container): frontend build with placeholder base, Go build with embedded frontend, nginx with `sub_filter`, Edge headless via puppeteer-core under two prefixes, UI login, deep-link reload, service worker scope, refresh through the prefix, websocket. Details in `ARCHITECTURE.md` "Spike findings".
- Did NOT run: the `Dockerfile` (Docker and WSL are not installed on the dev PC), real Supervisor ingress, arm64, anything on Home Assistant.

## Completed artifacts
- `Dockerfile`, `nginx.conf`, `run.sh` (spike versions; Dockerfile unbuilt, base images pinned by tag only).
- `spike/browser-check.mjs` (needs `SPIKE_USER`/`SPIKE_PASSWORD` env, puppeteer-core, Edge), `spike/test-front.conf` (test-only ingress mimic).
- Docs: `ARCHITECTURE.md`, `docs/tasks/00-index.md`, `01-spike-subpath.md`, `02-autologin.md`.

## Toolchain (installed with winget on the dev PC, 2026-12-22)
Go 1.27.5, pnpm 12.30.1 (upstream pins 12.29.0; works), Node 26.15.0 (already present), freenginx 1.31.7, WinLibs gcc 16.2.0 UCRT (CGO is required: the sqlite driver; `CGO_ENABLED=0` fails). Pinned upstream: tag `v2.9.1`.
Native build recipe: clone tag; `VIKUNJA_FRONTEND_BASE=/__VIKUNJA_BASE__/ pnpm install --frozen-lockfile && pnpm run build` in `frontend/` (write `src/version.json` first); `CGO_ENABLED=1 go build` in the repo root. Quirks: git `autocrlf=true` on this PC breaks the embedded `pkg/modules/mcp/skills/*/SKILL.md` (panic at start); strip CR from them (a Linux image build is not affected). Run with `VIKUNJA_CORS_ENABLE=false`, sqlite paths and a secret in env. Scratch `C:\temp\vikunja\` was deleted; re-clone for task 02.

## Decisions
- Variant B (user, 2026-12-22): automatic sign-in through ingress.
- GO for own image + nginx `sub_filter` on `X-Ingress-Path` (also rewrites `window.API_URL`, cookie path, websocket headers).
- New requirement (user, 2026-12-22): other add-ons / Home Assistant must be able to create tasks automatically -> API tokens through a second internal listener, task 05 (design in `ARCHITECTURE.md` Problem 3). Vikunja stays the chosen app.
- No new dependencies beyond nginx, Node/pnpm, Go build tools (gcc only for the native fallback).

## Blockers / open questions
- Docker image build unverified until CI (task 04) or a machine with Docker.
- Auto sign-in cookie transport choice (task 02 decides).

## Context judgment
Task 02 is a new piece of work reusing only the docs: start a new chat.

## Prompt for next session
```
Work in e:\src\home-assistant-addons\vikunja. Read CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, then implement docs/tasks/02-autologin.md. When done update 00-index.md, ARCHITECTURE.md (Problem 2 findings), HANDOFF.md, write the spec of task 03 (new-task skill), commit with explicit paths, do not push.
```
