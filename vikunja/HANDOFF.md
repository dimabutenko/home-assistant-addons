# vikunja handoff

## Status (2026-12-22)
Tasks 01 (spike) and 02 (auto sign-in) DONE. Task 03 spec written, not started. No `config.yaml` yet.

## What ran / what did not
- Ran natively on Windows (not in a container), with a test front proxy mimicking ingress (`spike/test-front.conf`): `run.sh` (with `DATA_DIR`/`RUN_DIR`/`APP_DIR`/`NGINX_CONF`/`AUTOLOGIN_JS` overrides) on a fresh data dir created the user once; a second start kept `autologin` unchanged and created nothing; `spike/autologin-check.mjs` (Edge headless, two prefixes) ALL PASSED: first load signed in without login page, deep link, no repeated login while the token is valid, token deleted -> signs in again, expired token -> refresh through the prefix (200), no console errors; a request to `/_autologin` from a non-allowed source address got 403; websocket handshake 101 under both prefixes.
- Did NOT run: the `Dockerfile` (no Docker/WSL on the dev PC; `autologin.js` COPY line added unbuilt), real Supervisor ingress, arm64, anything on Home Assistant, file mode 600 (NTFS ignores it), busybox `sh`/alpine behaviour of `run.sh` (tested with Git Bash `sh`).

## Completed artifacts
- Task 02: `autologin.js`, `run.sh` (user creation, secret, generated nginx fragments), `nginx.conf` (`/_autologin`, inject include), `Dockerfile` (copies `autologin.js`), `spike/autologin-check.mjs`, `ARCHITECTURE.md` Problem 2 rewritten with the confirmed design, `docs/tasks/03-addon-files.md`.
- Earlier: spike files, `spike/browser-check.mjs`, `spike/test-front.conf`, docs.

## Toolchain (winget on the dev PC; none of it is in PATH of Git Bash by default)
Go 1.27.5 (`C:\Program Files\Go\bin`), pnpm 12.30.1, Node 26.15.0, freenginx 1.31.7 (WinGet Links), WinLibs gcc 16.2.0 UCRT (CGO needed). Pinned upstream tag `v2.9.1`.
Native build recipe: clone tag with `-c core.autocrlf=false`; in `frontend/` write `src/version.json`, then `pnpm install --frozen-lockfile && pnpm run build` with `VIKUNJA_FRONTEND_BASE=/__VIKUNJA_BASE__/`; `CGO_ENABLED=1 go build` in the repo root. **Run the build from PowerShell, not Git Bash:** Git Bash rewrites `/__VIKUNJA_BASE__/` in the env into `C:/Program Files/Git/...` (broke asset URLs in my first build). Native nginx test needs `temp/` and `logs/` dirs next to the test conf and `mime.types` copied there; paths in the conf rewritten from `/run/vikunja`. puppeteer-core + Edge for the check; wait about a minute between runs (login rate limit). Scratch `C:\temp\vikunja\` deleted; re-clone and rebuild (~5 min) for task 03's native check.

## Decisions
- Variant B (user): automatic sign-in through ingress; implemented as in `ARCHITECTURE.md` Problem 2 (nginx posts the credentials itself, no CGI; injected sync-XHR script).
- User created through the CLI, registration always closed.
- Added runtime packages: none (alpine nginx + busybox only). `jq` may be needed for options in task 03: record it there.
- Requirement: other add-ons / Home Assistant create tasks via API tokens: task 05.

## Blockers / open questions
- Docker image build and real ingress unverified until task 04.
- Rate limit: 429 on `/_autologin` leaves the login page; task 03 decides whether to add one delayed retry and documents it.
- `arch` list (ARCHITECTURE says aarch64; amd64 useful for the dev PC) decided in task 03.

## Context judgment
Task 03 is a different kind of work (manifest, docs, icons, tests) and the chat now holds long build/test logs: start a new chat.

## Prompt for next session
```
Work in e:\src\home-assistant-addons\vikunja. Read CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, then implement docs/tasks/03-addon-files.md (use the new-addon and addon-check skills). When done update 00-index.md, HANDOFF.md, write the spec of task 04 (new-task skill), commit with explicit paths, do not push.
```
