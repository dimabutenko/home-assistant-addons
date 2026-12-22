# vikunja handoff

## Status (2026-12-22)
Tasks 01, 02, 03 DONE. Task 04 IN_PROGRESS: workflow `.github/workflows/build-vikunja.yml` written and committed, NOT pushed, so no image exists yet and the real-instance checks have not run. Spec of task 05 written (`docs/tasks/05-api-listener.md`). The Docker image has never been built.

## Task 04 state
- Workflow: native runners (amd64 `ubuntu-24.04`, arm64 `ubuntu-24.04-arm`, no QEMU), per-arch tags `0.1.0-amd64` / `0.1.0-arm64`, then a `manifest` job creates `0.1.0` and `latest` (multi-arch, needed because `config.yaml` `image:` has no `{arch}`). `provenance: false` so the manifest list contains plain images. YAML parsed with PyYAML only; never run on GitHub. The arm64 runner label and free availability for this repository are assumed (public repo), not checked.
- Dockerfile change (not built): `rm -rf node_modules` after the frontend build, so the Go stage does not copy about a GB of dev dependencies. Tests still pass (11 OK).
- Open until the user pushes: first build result, build time and image size per arch (record in `ARCHITECTURE.md` open risks), install on Home Assistant, then the read-only checks listed in the task 04 spec (state `started`, one "Auto sign-in user created.", ingress loads signed in, watchdog 200). Dockerfile fixes from the first build, if any, come after that.
- `addon-check`: all rows pass except nothing outstanding on the CI row (workflow covers `vikunja/**` and `image:` is set); `reference.md` row updated.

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
Two paths. After the push: continue task 04 in a NEW chat (it reads the Actions result and the real instance; short context). Task 05 is a different subsystem (nginx listener): also a new chat, after 04 is DONE.

## Prompt for next session (after the user pushed and the run finished)
```
Work in e:\src\home-assistant-addons\vikunja. Read CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, then finish docs/tasks/04-ci-release.md: read the GitHub Actions result of build-vikunja.yml (gh run view), fix the Dockerfile if the build failed, record build time and image size, then do the read-only checks on the real Home Assistant (standing permission in the root CLAUDE.md). Update 00-index.md and HANDOFF.md, commit with explicit paths, do not push; ask me before any push. Next after that: docs/tasks/05-api-listener.md.
```
