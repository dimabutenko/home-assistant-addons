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
- [ ] Code and tests green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
