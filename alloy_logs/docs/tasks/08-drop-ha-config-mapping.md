# 08 — Remove the `homeassistant_config` mapping, release 0.4.1

**Goal:** the add-on has no access to the HA config folder; its only mapping is its own config folder.

## Scope
`config.yaml`, `run.sh`, `tests/test_addon.py`, `CHANGELOG.md`, `DOCS.md`, `ARCHITECTURE.md`. No changes in `backend/`, `ui/`,
`nginx.conf`, `translations/`.

## Changes
- `config.yaml`: `version: 0.4.1`; `map: [app_config:rw]`, without the comment about the copy.
- `run.sh`: remove the one-time copy. Keep the line that turns the old default `/homeassistant/alloy` in the options into
  `/config`: an installation that still has it stored would otherwise stop with "no *.alloy files".
- `tests/test_addon.py`: `map`; the copy-step tests become checks of the remaining line (old default, with and without a trailing
  slash, gives `/config`; a custom folder is unchanged); `run.sh` copies nothing from the HA config folder.
- `DOCS.md`: drop the sentence about the copy at the first start of 0.4.0 and the read-only mapping.
- `ARCHITECTURE.md`: replace the sentence about `homeassistant_config:ro`.
- `CHANGELOG.md`, `## 0.4.1`: the access to the HA config folder is removed; when updating from 0.3.x, install 0.4.0 first or
  put the `*.alloy` files into the add-on config folder by hand.

## Constraints
- No new dependencies, options or privileges.
- The files in HA `/config/alloy` are not touched; deleting them is the user's choice.
- No push without approval. The agent does not change anything on HA.

## Verification
Before the push (this PC):
- `python tests/test_addon.py`.
- `go vet ./... && go test ./...` in `backend/`, `npm test && npm run build` in `ui/` (unchanged code, as a regression check).
- Cannot run here: the Docker image build, the mappings. HA is their first run.

After the push, on HA:
- The user updates the add-on with the backup option on.
- Agent, read-only: version 0.4.1, started, 5 files parsed, all components healthy, `editable` true, no errors in the log; the
  add-on info (websocket `supervisor/api`) shows no HA config mapping, if it reports mappings.

Recovery: restore the 0.4.0 backup.

## Definition of Done
Checks green, committed, pushed after approval, HA checks passed, `00-index.md` and `HANDOFF.md` updated. What did not run is
listed in `HANDOFF.md`.
