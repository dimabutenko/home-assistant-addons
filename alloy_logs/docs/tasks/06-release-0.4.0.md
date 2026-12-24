# 06 — Move to the add-on's config folder, release 0.4.0

**Goal:** the editor of task 05 saves on HA, to the add-on's own config folder; the add-on can write nothing in the HA config folder.

## Scope
`config.yaml`, `run.sh`, `nginx.conf`, `translations/en.yaml`, `backend/main.go` and `save.go` (the default folder and one
message), `tests/test_addon.py`, `CHANGELOG.md`, `DOCS.md`, `README.md`, `ARCHITECTURE.md`. No changes in `ui/`.

## Changes
- `config.yaml`: `version: 0.4.0`; `map: [app_config:rw, homeassistant_config:ro]` (Supervisor 2026.12.4 on HA; `addon_config` is
  the deprecated name); `config_dir` default `/config` (on the host: the add-on's folder among the add-on config folders).
- `run.sh`: the old default `/homeassistant/alloy` in the options means `/config`. If `/config` has no `*.alloy` and
  `/homeassistant/alloy` has, they are copied once. Old files are left in place and no longer read. Saving is on only for `/config`.
- `nginx.conf`: `/-/reload` and `/-/support` return 403 through Ingress. The save reload goes to 127.0.0.1:12346 directly and the
  watchdog uses `/-/ready`, so neither is affected.
- `DOCS.md`, `README.md`: the new folder, editing and download; the files on HA are the master copy; backups in `/data/backups`;
  run-time errors are not rolled back.

No AppArmor profile: it was only needed to limit a writable HA config mapping. `homeassistant_config:ro` stays for this release,
for the copy; task 08 removes it.

## Constraints
- No new dependencies, options or privileges besides the add-on's own folder.
- No push without approval. The agent does not save files or change anything on HA.

## Verification
Before the push (this PC):
- `python tests/test_addon.py`, extended: `map`; the default folder; the copy step of `run.sh` run with `sh` on temporary folders
  (first start, second start, custom folder, nothing to copy); nginx blocks the two paths.
- `go vet ./... && go test ./...`, `npm test && npm run build`.
- Cannot run here: `nginx -t`, the Docker image build, the mappings. HA is their first run.

After the push, on HA:
- The user updates the add-on with the backup option on.
- Agent, read-only: version 0.4.0, started, the copy is in the log, no errors, all components healthy, `editable` true.
- User: edit a comment, save, see the notice; press Download in the HA panel; check in Grafana that journal, syslog and push lines
  still arrive.
- Agent: the saved file differs only in that comment.

Recovery: restore the 0.3.0 backup; the old files are untouched.

## Definition of Done
Checks green, pushed after approval, HA checks passed, task 05 marked `DONE`. What did not run is listed in `HANDOFF.md`.
