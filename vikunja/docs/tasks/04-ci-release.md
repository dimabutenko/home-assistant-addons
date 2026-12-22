# 04 — CI image build, release 0.1.0, check on Home Assistant

## Goal
A GitHub Actions workflow builds the `vikunja` image for `aarch64` and `amd64` and pushes it to `ghcr.io/dimabutenko/ha-addon-vikunja:0.1.0`; the add-on installs and runs on the real Home Assistant (read-only checks from this PC), which also settles the items the native runs could not: the Docker build, real Supervisor ingress, arm64.

## Scope
In:
- `.github/workflows/build-vikunja.yml` modelled on `build-twinkly.yml`: `paths:` filter `vikunja/**` and the workflow itself, per-arch build with Buildx, push to ghcr with the version tag from `config.yaml`; fix whatever the first real build reveals in `Dockerfile` (the file has never been built: node/pnpm stage, Go CGO stage, alpine stage; `autologin.js` copy; `chmod +x`; `/run/vikunja` exists at start; `mkdir /run` is not needed on alpine).
- Record build time and image size per arch in `ARCHITECTURE.md` (open risk "build time and size on arm64").
- Commit the workflow only; do not push (the user pushes after approval; the build runs on the push). Steps that need the pushed image wait for that.
- After the image exists: with the standing read-only permission from the root `CLAUDE.md`, check on the real instance: add-on version and state, add-on log (user created once, no errors), ingress panel loads signed in (Supervisor ingress API or the browser the user opens), `Set-Cookie` and `X-Ingress-Path` behave as in the test mimic, watchdog URL answers. Do not change Home Assistant options.
- Update `.claude/skills/addon-check/reference.md` row (CI column) and `ARCHITECTURE.md` "Not verified"/"Open risks".
Out: the API listener (task 05), changes to Vikunja version, anything that writes to Home Assistant.

## Constraints
- Rules of the root `CLAUDE.md` (never `git push` without explicit approval; no `Co-Authored-By`) and `.claude/rules/addon-manifest.md`.
- Base image digests stay pinned; any bump is recorded with its source.
- No secrets, addresses or tokens of the real installation in the repo, logs or chat.
- Do not claim "works on Home Assistant" until read from the real system.

## Verification
- `addon-check` on `vikunja`: all rows pass, CI row now passes (workflow covers the folder, has `image:`).
- `python tests/test_addon.py` from `vikunja/` still passes.
- Workflow YAML syntax check locally (`python -c "import yaml; yaml.safe_load(open(...))"`); the build itself runs on GitHub only: report its result from the Actions page / `gh run view` after the push.
- Real instance (after push and install by the user): add-on state `started`, log shows one "Auto sign-in user created.", ingress panel loads without a login page, `/api/v1/info` through the watchdog returns 200.
- Cannot run here: Docker build (no Docker on the dev PC), arm64.

## Definition of Done
- [ ] Workflow committed; first build result recorded (or marked pending the user's push).
- [ ] `Dockerfile` fixes from the first build, if any, committed and noted in `HANDOFF.md`.
- [ ] Real-instance checks recorded in `HANDOFF.md` with what was and was not verified.
- [ ] `docs/tasks/00-index.md`, `HANDOFF.md`, `reference.md` updated; spec for task 05 written.
- [ ] Committed with explicit paths.
