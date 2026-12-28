# 77 — Reusable blocks: the expander

**Goal:** the backend expands `stage.use` into plain stages, and `run.sh` starts Alloy on the expansion (`ARCHITECTURE.md`,
"Reusable blocks").

## Scope
`backend/expand.go`: read definitions, expand a folder, return the expanded files and the map from each expanded stage to
its origin. Command `alloy-graph expand <config> <out>`; `run.sh` uses it instead of `cp`.

## Constraints
- No new dependency. The parser of `grafana/alloy/syntax`, edits by byte ranges; comments and formatting stay.
- A file without `stage.use` is copied byte for byte: the current files of the user give the same running copy as now.
- An error names file, line and cause, and `run.sh` stops with it. Definitions never reach the running copy.

## Verification
`go vet ./... && go test ./...`: every parameter kind and escaping (quotes, backslashes, backticks, newlines; Alloy and
LogQL strings), `// if:`, slots, `stage.use` in a `stage.match`, a definition of several stages, each error, the map.
`alloy validate` on an expanded made-up folder (`ALLOY=<file>`, else skipped). `python tests/test_addon.py`.

## Definition of Done
- [x] Code and tests green.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `go vet ./... && go test ./...` and `tests/test_addon.py` pass; `alloy validate` of the stock Alloy 1.23.0 passes on the
  expanded made-up folder; linux/arm64 builds.
- The 5 files of a local copy of the user's config (`before` of an earlier check, not read from HA now) come out equal.
- Not run: `run.sh` in a container, the image build, HA.
