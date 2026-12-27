# 82 — Reusable blocks: change the definition

**Goal:** a change of a definition is applied to every place in one save (mockup 4).

## Scope
A page of a definition with its stages, edited by the stage forms, and the list of places in all processes. Save: only the
stages which differ from the old definition are rewritten in each place. Places changed by hand are unchecked; `Compare`
shows the difference, checking one overwrites its template stages, `Detach` removes its markers. Delete of a definition
detaches all its places.

## Constraints
One save of the definition and the pipeline files, with the diff, all or nothing. A new required parameter is asked for
every place before the save. The limits of a save (512 KiB a file, 1 MiB together) as now.

## Verification
`npm test` (changed, added, removed and reordered template stages; own stages and comments of a place survive; a new
parameter), `docs/tasks/82-check/` with a save and `alloy validate`; light, dark, 390 px.

## Definition of Done
- [ ] Code, tests and check green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
