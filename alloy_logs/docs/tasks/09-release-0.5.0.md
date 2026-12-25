# 09 — Release 0.5.0: stage operations

**Goal:** the stage operations of task 07 (add, delete, reorder, move into or out of `stage.match`) work in the add-on on HA.

## Scope
`config.yaml`, `CHANGELOG.md`, `DOCS.md`, `README.md`. No code changes.

## Changes
- `config.yaml`: `version: 0.5.0` (a new feature, no change of options, mappings or privileges).
- `CHANGELOG.md`, entry `0.5.0`: on the stage page of a `loki.process` stages can be added, deleted and reordered, also into and
  out of `stage.match`; all pending changes are shown as one diff and saved together, with the checks, backup and restore of 0.4.0.
  Its limit: an added `stage.match` takes nested stages only after it is saved.
- `DOCS.md`, "Editing": replace "add, remove or reorder stages by editing the whole `loki.process`" with how to do it on the
  stage page (drag and drop, delete, add, review, save, undo of pending changes), with the button names taken from the UI code,
  and the limit above.
- `README.md`: say that stages can also be added, removed and reordered on the graph page.

## Constraints
- No new dependencies, options or privileges. A bug found on HA is a separate task with its own version.
- No push without approval. The agent does not save files or change anything on HA.

## Verification
Before the push (this PC):
- `python tests/test_addon.py`, `go vet ./... && go test ./...`, `npm test && npm run build`, the `addon-check` skill.
- Cannot run here: the Docker image build. HA is its first run.

After the push, on HA:
- The user updates the add-on with the backup option on.
- Agent, read-only: version 0.5.0, started, no errors, all components healthy, `editable` true; keeps the hashes of the files.
- User, in the HA panel: press Download; on a `loki.process` stage page add a `label_drop` stage, set its value to a label that
  does not exist (`release_check`; the template value `name` is a label in use), drag it to another place, review, save.
- Agent: only that file changed, only by the added stage; all components healthy.
- User: delete that stage, save; check in Grafana that journal, syslog and push lines still arrive.
- Agent: the hash of the file equals the one before the test; all components healthy.

Not checked on HA: touch input and a narrow window.

Recovery: the previous file is in `/data/backups` and in the downloaded zip; the add-on itself returns to 0.4.1 from the backup.

## Definition of Done
Checks green, pushed after approval, HA checks passed. What did not run is listed in `HANDOFF.md`.
