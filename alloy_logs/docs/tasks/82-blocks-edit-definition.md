# 82 — Reusable blocks: change and delete a definition

**Goal:** a definition is edited once and every place follows it (mockup 4).

## Scope
A page of a definition: its stages edited by the stage forms, its parameters, and the list of places in all processes.
Save shows the diff of the definition and of the expanded places. A new required parameter or a removed one changes the
places in the same save. Delete detaches every place.

## Constraints
One save, all or nothing, with the existing limits (512 KiB a file, 1 MiB together). A definition that no place can expand
is not saved.

## Verification
`npm test` (changed, added, removed and reordered stages; a new and a removed parameter; delete), `docs/tasks/82-check/`
with a save and `alloy validate`; light, dark, 390 px.

## Definition of Done
- [x] Code, tests and check green.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `npm test` (215 pass, 2 skipped: no `ALLOY_CONFIG_DIR`), `npm run build`, `go vet`, `go test`, `tests/test_addon.py` pass.
- `82-check` in headless Edge behind the CSP, light, dark and 390 px: a stage changed in its form, removed, moved, added and
  undone; a new required and a removed parameter; the save; delete with its save. No violation, no overflow; the saved folder
  passes `alloy validate` (stock Alloy) after the delete. The only console line is the missing `favicon.ico` of the check.
- Not run: the patched Alloy, the image, HA, a copy of the files of HA. The user has not seen the page.
