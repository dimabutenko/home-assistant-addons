# 73 — Debugger: path, source streams and join in the recorder

**Goal:** the recorder serves every line with its source, the labels after each rule, and the lines the rules drop
(`70-debug-path.md`, "Path", "Recorder").

## Scope
`backend/debug.go`, a new `backend/debug_path.go` (path from the files, parser of the source messages, join), tests.

- State: `path` (with `after=0`: sources, rule components with their rule texts, what ends the path), `sourceErrors`.
- Entry: `source`, `dropped: {component, rule}`, `arrived` (has steps), `differs`.
- `GET debug/lines/<id>`: besides `messages`, `rules`: `[{component, rule, labels, dropped}]`, rule `0` is what the source
  read.
- A source message is parsed by its quoted fields, not cut at `|;|` (a line may hold it).

- From task 72: `replay` gives `dropped` with rule `0` when a component had no labels left. The debug message of
  `loki.source.api` may carry `__tenant_id__` in `Mapped`; the next component's rules see it.

## Constraints
The breakpoint and `lost` leave entries without steps alone. A recording of a component without a path behaves as now.
Memory only, nothing of a message in a log or an error.

## Verification
`go vet ./... && go test ./...` against a fake Alloy: source before and after the steps, equal lines at one instant, a drop
by a rule, syslog ignoring a drop, `differs`, `|;|` in a line, a source stream refused, streams closed on Stop, eviction,
`reloaded` by a changed rule. `-race` for the debugger tests; `python tests/test_addon.py`.
Then once against the patched Alloy on Windows with `api` and `syslog`.

## Definition of Done
- [ ] Code and tests green, the run with the real Alloy done.
- [ ] `00-index.md` and `HANDOFF.md` updated.
