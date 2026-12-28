# 78 — Reusable blocks: the backend API

**Goal:** the page can read and save definitions and places, and everything that reads "what Alloy runs" knows the expansion.

## Scope
- `GET /api/pipeline`: `blocks: [{name, hash, source, title, params, slots, stages, error}]`; `stage.use` with its slots.
- `PUT /api/file` takes `blocks/<id>.stages` in the same all-or-nothing save; validation and the running copy get the
  expansion, errors of `alloy validate` name the file and line of the source.
- `POST /api/expand`: the expansion of the folder with given changes, nothing saved.
- "Stale", the debugger (recording, path, reload check) and the dry runs use the expansion. `GET /api/download` has
  `blocks/` and `expanded/`.

## Constraints
- No other path with a separator is accepted; a symlink is refused.
- A change of definitions reloads Alloy only when the running copy changes.
- Backups and rollback as for `.alloy` files; the folder is made on the first save.

## Verification
`go vet ./... && go test ./...`: read, create, change, delete, conflict by hash, bad names (traversal, upper case, hyphen,
other suffix), a mapped validation error, rollback of a mixed save when the reload fails, the running copy without
`blocks/`, not stale after a start and after a save, the zip. `python tests/test_addon.py`.

## Definition of Done
- [x] Code and tests green.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `go vet ./... && go test ./...` (without `ALLOY`) and `tests/test_addon.py` pass; linux/arm64 builds. With the stock
  Alloy 1.23.0 the new test of a moved `alloy validate` message passes; the two differential tests of the debugger fail
  with that binary, as it has no live debugging of sources (they need the patched Alloy, not run).
- Decisions: `expanded/` is in the zip only when a file has a `stage.use`; when the expansion fails the zip has
  `expanded/ERROR.txt` instead. A message of `alloy validate` which is moved to another line loses its quoted text and
  column. Messages of a failed reload are not mapped.
- Fixed here: since task 77 `alloy-graph expand` also copied hidden `*.alloy` files (`._a.alloy`); they are left out again.
- Not run: the web tests (`web/` unchanged; the page does not show blocks before task 79), the image build, HA.
