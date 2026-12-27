# 77 — Reusable blocks: definitions in the backend

**Goal:** the backend reads and saves block definitions, `<config>/blocks/<id>.stages` (`ARCHITECTURE.md`, "Reusable
blocks"). Alloy never sees them.

## Scope
`backend/`: `GET /api/pipeline` gains `blocks: [{name, hash, source, stages, error}]` (the stages in the shape of a
component's, byte ranges relative to the definition file); `PUT /api/file` takes `blocks/<id>.stages` (create, change,
delete) in the same all-or-nothing save as `.alloy` files; `GET /api/download` includes the folder.

## Constraints
- `<id>` is `[a-z0-9][a-z0-9-]{0,62}`; no other path with a separator is accepted; a symlink is refused.
- A definition is checked by the parser before a save (stages only). `alloy validate` does not see it.
- Definitions never reach the validation folder or the running copy. A save of definitions only does not reload Alloy.
- Backups and rollback as for `.alloy` files; the folder is made on the first save.

## Verification
`go vet ./... && go test ./...`: read, create, change, delete, conflict by hash, bad names (traversal, upper case, other
suffix), a definition which does not parse, rollback of a mixed save when the reload fails, the running copy and the
validation folder without `blocks/`, the zip. `python tests/test_addon.py`.

## Definition of Done
- [ ] Code and tests green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
