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
- [ ] Code, tests and check green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
