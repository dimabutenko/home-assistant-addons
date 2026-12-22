# 03 — Add-on files: manifest, options, docs, icons, tests

## Goal
The `vikunja` folder is a complete Home Assistant add-on as far as files go: `config.yaml` with ingress, a working option to switch auto sign-in off, documentation, icons, offline tests and the `addon-check` table all green, so that task 04 only has to build and release the image.

## Scope
In:
- `config.yaml`: name, version `0.1.0`, slug `vikunja`, `ingress: true`, `ingress_port: 8099`, `panel_icon`, `arch: [aarch64, amd64]` (decide against `ARCHITECTURE.md`, which says aarch64; record the answer), `image: ghcr.io/dimabutenko/ha-addon-vikunja`, `watchdog` on `/api/v1/info` through nginx, `init: false` if the base needs it, `map`/`ports` none, minimal privileges. Options: `autologin` (bool, default true) and `timezone`/log level only if Vikunja needs them (justify each).
- `run.sh`: honour `autologin: false` (read `/data/options.json` with `jq` or busybox-only parsing; if `jq` is added, record it in `HANDOFF.md`): then no injected script, no `/_autologin` location (generate empty fragments / deny), normal Vikunja login, registration stays closed unless the user creates the account (decide and document; the auto sign-in user already exists).
- Behaviour of the rate-limit failure found in task 02 (HTTP 429 on `/_autologin` leaves the login page): document in `DOCS.md` troubleshooting; decide whether the script should retry once after a delay.
- `translations/en.yaml`, `README.md`, `DOCS.md` (setup, options table, trade-off "everyone who opens the panel is the same user", data in `/data`, backups, where the auto sign-in password lives and how to reset it), `CHANGELOG.md` (`## 0.1.0`), `icon.png` 128x128, `logo.png` 250x100 (Pillow, style of the other add-ons, see `new-addon` skill), upstream license notice (AGPLv3) in `DOCS.md`.
- Tests in `tests/` that run offline: `config.yaml` vs schema/options, `run.sh` generated fragments in a temp dir (`DATA_DIR`/`RUN_DIR` overrides already exist), `autologin.js` syntax check with `node --check`, nginx config check with the local nginx where it runs. Row for `vikunja` in `.claude/skills/addon-check/reference.md`.
- Pin base image digests in `Dockerfile` (look them up from the registry; record the source).
Out: CI workflow and image build (task 04), the internal API listener (task 05), anything on Home Assistant.

## Constraints
- Rules of the root `CLAUDE.md` and `.claude/rules/addon-manifest.md` (version == top `CHANGELOG` entry, defaults satisfy schema, `/data` only, no secrets or real addresses in the repo).
- No new runtime dependency without a line in `HANDOFF.md`.
- Docker is not available on the dev PC: do not claim an image build.

## Verification
- `addon-check` skill on `vikunja`: all rows pass (CI row is expected to fail until task 04; say so).
- Test runner of `tests/` passes (command recorded in `HANDOFF.md`).
- Native run as in task 02 (`HANDOFF.md`) with `autologin: false`: login page appears, `/_autologin` returns 404/403, no injected script in `index.html`; with `true` the Edge check `spike/autologin-check.mjs` still passes.
- Cannot run here: Docker build, Home Assistant, arm64.

## Definition of Done
- [ ] All files in Scope exist; `addon-check` table shown (CI row noted).
- [ ] Option off/on verified natively as above.
- [ ] `docs/tasks/00-index.md` and `HANDOFF.md` updated; spec for task 04 written (`new-task`).
- [ ] Committed with explicit paths.
