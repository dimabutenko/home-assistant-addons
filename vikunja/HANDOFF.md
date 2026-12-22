# vikunja handoff

## Status (2026-12-22)
Tasks 01-04 DONE. Next: task 05 (`docs/tasks/05-api-listener.md`), TODO. Nothing is pushed beyond what the user pushed earlier.

## Task 04 result (real Home Assistant, read-only, websocket `supervisor/api`)
- Verified: add-on `0.1.0` installed, state `started`, `ingress: true`, arch aarch64+amd64, option `autologin: true`; the image pulled and runs.
- Through a Supervisor ingress session: index page 200 with the prefix substituted (no `__VIKUNJA_BASE__` left) and the auto sign-in script injected (no login page served); `/api/v1/info` 200, Vikunja v2.9.1; `/_autologin` GET 403 (by design, POST only), POST 200 with a token; the refresh cookie has `Path` under the ingress prefix, `HttpOnly`, `SameSite=Lax`. This matches the test mimic.
- NOT verified: the add-on log ("Auto sign-in user created." exactly once, no errors): SSH to the host is refused now and `/api/hassio/*` returns 401 for `HA_TOKEN`; the websocket `supervisor/api` cannot return plain-text logs. No visual check of the signed-in UI in a browser. The watchdog is off in the add-on info (`watchdog: false`), so the `/api/v1/info` check was done through ingress, not through the watchdog. Side effect of the check: one extra login session (refresh token) in Vikunja.
- Follow-up (minor): bump GitHub actions off Node 20 (annotation in the run).

## What ran / what did not
- Task 03, offline tests: `python tests/test_addon.py` from this folder (PyYAML, Pillow, sh; node and nginx used when found): 11 tests OK (manifest/CHANGELOG/translations, Dockerfile COPY and digest pins, icon sizes, `run.sh` with a fake `vikunja` and `nginx` for options absent/true/false and second start, `node --check autologin.js`, `nginx -t` with both fragment sets).
- Task 03, native run (rebuilt v2.9.1 on Windows, `run.sh` + nginx + test front proxy, as in task 02): `autologin: false` -> `/_autologin` 404, no injected script in `index.html`, registration works (user created through `/api/v1/register`); `autologin: true` on a fresh data dir -> user created, `spike/autologin-check.mjs` (Edge, two prefixes) ALL PASSED. Scratch `C:\temp\vikunja\` deleted afterwards.
- Did NOT run: the `Dockerfile` (no Docker), real Supervisor ingress, arm64, anything on Home Assistant, file mode 600 (NTFS), busybox `sh` on alpine (tests use Git Bash `sh`; `grep -E` with `[[:space:]]` is POSIX).
- `addon-check` (run by hand against the skill list): config keys, version == CHANGELOG, required files, Dockerfile COPY paths and digest pins, privileges (none), `reference.md` row: pass. CI row (item 5): FAILS as expected, no workflow yet (task 04).

## Completed artifacts
- Task 03: `config.yaml` (0.1.0, `arch: [aarch64, amd64]`, option `autologin`), `translations/en.yaml`, `README.md`, `DOCS.md`, `CHANGELOG.md`, `icon.png`, `logo.png`, `tests/test_addon.py`, `run.sh` option handling, `Dockerfile` with digest pins, reference row, `docs/tasks/04-ci-release.md`.
- Earlier: spike files, `autologin.js`, `nginx.conf`, `spike/*`.

## Decisions (task 03)
- `arch`: aarch64 + amd64 (ARCHITECTURE said aarch64 only; amd64 added for the dev PC and generic installs).
- `autologin: false`: no user created, `/_autologin` = 404 via `return 404;` in `login-body.conf`, nothing injected, registration OPEN (ingress-only reachable). An existing auto user and `/data/autologin` are kept.
- Option parsed with `grep` on `/data/options.json`: no `jq`, no new runtime package.
- 429 on `/_autologin`: no retry, documented in `DOCS.md`.
- Only one option; no timezone/log level (not needed yet).
- Base digests (multi-arch index, from Docker Hub registry API, 2026-12-22): `node:26.15.0-alpine`, `golang:1.27-alpine`, `alpine:3.22`.
- Reset of the auto sign-in account is not supported in place (documented).

## Blockers / open questions
- Docker build and real ingress unverified until the user approves a push and the Actions run finishes (never push without approval).
- Requirement: other add-ons / Home Assistant create tasks via API tokens: task 05 (spec after 04).

## Toolchain (winget/npm on the dev PC; not in the PATH of Git Bash by default)
Go, Node 26.15.0, pnpm (npm install -g pnpm@12.30.1; `pnpm` missing from PATH until `%APPDATA%\npm` is added), freenginx 1.31.7 (WinGet Links), WinLibs gcc. Native build recipe: clone tag with `-c core.autocrlf=false`; `frontend/src/version.json`; `pnpm install --frozen-lockfile && pnpm run build` with `VIKUNJA_FRONTEND_BASE=/__VIKUNJA_BASE__/` **from PowerShell, not Git Bash** (path mangling); `CGO_ENABLED=1 go build`. puppeteer-core is installed in a scratch dir, not in the repo. Wait about a minute between Edge runs (login rate limit).

## Context judgment
Task 05 is a different subsystem (nginx listener): start it in a NEW chat.

## Prompt for next session
```
Work in e:\src\home-assistant-addons\vikunja. Read CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, then implement docs/tasks/05-api-listener.md. Verify, update 00-index.md and HANDOFF.md, commit with explicit paths, do not push; ask me before any push.
```
