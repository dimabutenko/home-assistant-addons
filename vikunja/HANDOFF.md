# vikunja handoff

## Installed and checked (2026-12-28): 0.3.1 on Home Assistant
- Read-only check: 0.3.1 started; log shows the owner registered and the old account renamed, no `ERROR: sign-in:` / `ERROR: email change:`, email change 200, API token requests 200; ingress index, `/api/v1/info` and `/_whoami` 200.
- NOT verified there: a second user (read-only share, refusals, Inbox removal), file mode of `/data/ha_users.json`.
- Resolution of ticket #346 updated (outcome: fixed; the ticket is left open). The "Next" notes below are done. No planned task remains.

## Task 08 (2026-12-28): email change in the panel, 0.3.1, pushed
- nginx `user/settings/email` -> `ha_users.py`, which puts in the account's password (`PUT` from the frontend).
- Verified: 19 tests OK; native run with the official v2.9.1 binary and headless Edge: two users changed their own email with an empty password field. NOT verified: Docker (CI), real ingress, Home Assistant.
- Next: the user installs 0.3.1 (replaces the 0.3.0 step below), opens the panel first and changes the email.

## Now (2026-12-28): 0.3.0 pushed and built, not installed
- `origin/main` = e4831fe (user approved the push). Actions run 52216211501 succeeded, so the Docker build passes. The "NOT pushed / not built" notes below are older.
- Next: the user makes a backup, updates the add-on and opens the panel first. Then a read-only check on Home Assistant (version, state, log lines "is the owner of this installation" and no "ERROR: sign-in:", ingress). Then update the Resolution of ticket #346 (it still says "not pushed").

## Task 07 (2026-12-28, ticket #346): only the owner creates projects (still 0.3.0)
- Owner's decision before the push. nginx `auth_request` -> `ha_users.py` `GET /_owner`; the others' own Inbox is deleted. Committed on `vikunja/ha-users`, NOT pushed, not built, not installed.
- Verified: `python tests/test_addon.py` 18 OK. Native run (official v2.9.1 Windows binary, `run.sh`, nginx, headers sent by the test client, headless Edge): second user gets 403 on create, duplicate, import, restore and MCP, reads work, no own Inbox, UI loads and shows the refusal message; the owner creates and duplicates.
- NOT verified: Docker, `auth_request` in alpine's nginx (expected to be built in), real ingress, Home Assistant.
- Consequence: the others have no project they can write to, so "Add a task" on their home page cannot succeed. The API listener (8100) is not restricted.

## Task 06 (2026-12-28, ticket #346): one account per Home Assistant user, version 0.3.0
- Committed on branch `vikunja/ha-users` (worktree of `origin/main`). NOT pushed, not built in CI, not installed.
- New runtime package: `python3` (for `ha_users.py`). Design and decisions: `ARCHITECTURE.md`, Problem 2.
- Verified: `python tests/test_addon.py` 17 OK. Native run (official v2.9.1 Windows binary, `run.sh`, nginx, a test proxy that sets the ingress headers, headless Edge): update from 0.2.4 data (renamed, name set, tasks and an API token kept), fresh data, second user reads and gets 403 on write, switching users in one browser.
- NOT verified: Docker build, `python3` on alpine, real ingress headers and path prefix, file mode 600, anything on Home Assistant.
- After install the owner must open the panel before the other users (`DOCS.md`, "Updating from 0.2.x").

## Status (2026-12-22)
Tasks 01-05 DONE (05: committed locally, NOT pushed; the new version 0.2.0 is not built in CI and not installed). No further planned task: next step is the user's push approval, the CI build, install of 0.2.0 on Home Assistant and a real call from another add-on.

## 0.2.1 (arch change)
At the user's request amd64 is dropped: `config.yaml` `arch: [aarch64]`, workflow builds arm64 only (no manifest job), version 0.2.1. The 0.2.0 image on ghcr is a multi-arch index; 0.2.1 and `latest` become arm64-only. Not pushed yet.

## Task 05 result (API listener, version 0.2.0)
- `nginx.conf`: second `server` on 8100 (no published port), `map` accepts only `Authorization: Bearer tk_<hex>`; only `/api/v1|v2/`; login/logout/register/auth/user token|password|settings|deletion|confirm|totp|export/tokens/share auth/ws refused (403); everything else 404; `Set-Cookie` dropped. No IP allow-list (Supervisor range not verified here). Ingress server block unchanged.
- Verified natively: official v2.9.1 Windows binary (downloaded from the GitHub release into scratch, deleted afterwards) + the real `nginx.conf` with the 8099/8100 listeners. Token created with `PUT /api/v1/tokens` and `POST /api/v2/tokens`; tasks created with `PUT /api/v1/projects/:id/tasks` and `POST /api/v2/projects/:id/tasks`, read back with `GET /api/v1/tasks/:id`; without token, with a session JWT and with a bad `tk_` all 401; login/register/tokens/refresh/ws 403; `/_autologin` on 8100 404.
- `python tests/test_addon.py`: 12 tests OK (new `ApiListener`: real nginx with substituted ports in front of a fake upstream, checks 401/403/404, upstream not hit on rejection, no `Set-Cookie`).
- NOT run: `run.sh` itself in this native run (nginx started directly with the generated fragments of the autologin-off kind), `spike/autologin-check.mjs` (needs the frontend build with the placeholder base, not rebuilt; the ingress server block is textually unchanged), Docker, anything on Home Assistant, a call from another add-on, the hostname form on a real install (documented from Supervisor convention, unverified). `addon-check` done by hand (version == CHANGELOG, files, port tests); the CI path filter was not changed.
- Docs: `DOCS.md` section with the token steps and a `rest_command` example (placeholders only).

## Task 04 result (real Home Assistant, read-only, websocket `supervisor/api`)
- Verified: add-on `0.1.0` installed, state `started`, `ingress: true`, arch aarch64+amd64, option `autologin: true`; the image pulled and runs.
- Through a Supervisor ingress session: index page 200 with the prefix substituted (no `__VIKUNJA_BASE__` left) and the auto sign-in script injected (no login page served); `/api/v1/info` 200, Vikunja v2.9.1; `/_autologin` GET 403 (by design, POST only), POST 200 with a token; the refresh cookie has `Path` under the ingress prefix, `HttpOnly`, `SameSite=Lax`. This matches the test mimic.
- Add-on log (supplied by the user, 2026-12-22): exactly one "Auto sign-in user created.", migrations OK, Vikunja v2.9.1 listening on 127.0.0.1:3456, no errors. In the user's browser the ingress page loaded signed in: `POST /api/v2/login` 200 then requests with `auth=session`, refresh `POST` 200, websocket 101 through ingress. The only `[error]` is my own `GET /_autologin` (403 by design).
- NOT verified: the watchdog is off in the add-on info (`watchdog: false`), so `/api/v1/info` was checked through ingress. Side effect of my check: one extra login session in Vikunja.
- Minor, not fixed: nginx `[warn]` "upstream response is buffered to a temporary file" for the large JS/CSS assets (harmless; could set `proxy_max_temp_file_size 0` or larger `proxy_buffers`). Vikunja 2.9.1 also exposes `/api/v2/*` (the frontend uses v2, `/api/v1/info` still answers): task 05 must check which API prefix API tokens use.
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
No planned task remains. After the user approves the push: new chat for the CI check and the install check (read-only on Home Assistant).

## Prompt for next session
None until the push is approved and 0.2.0 is built.
