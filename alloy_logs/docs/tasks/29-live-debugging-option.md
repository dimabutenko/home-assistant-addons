# 29 — Option `live_debugging`

**Goal:** live debugging of Alloy is switched by an add-on option, on by default, without editing the user's files.

## Scope
- Option `live_debugging` (bool, default `true`) with its translation.
- `run.sh` adds `livedebugging { enabled = true }` to the generated `zz-logging.alloy`, unless a config file has the block.
- Out: picking lines for the dry run in the page.

## Constraints
- The user's `*.alloy` files are not written.
- A second `livedebugging` block stops Alloy, so the add-on must never create one.

## Verification
`python tests/test_addon.py` (runs the step of `run.sh`); `alloy validate` on the generated file. Cannot run here: the
Docker image, HA.

## Definition of Done
- [x] Checks green; version, CHANGELOG and DOCS updated.
- [x] Committed; `00-index.md` and `HANDOFF.md` updated.
- [ ] The user has run it on HA; the hand-added block is gone from `00-write.alloy`.
