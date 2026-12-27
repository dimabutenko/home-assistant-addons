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

## Results (2026-12-27)
- `backend/debug_path.go` (path, parser, replay check, join), `debug.go`; tests in `debug_path_test.go`.
- Passed on Windows: `go vet`, `go test`, `-race` for the debugger tests, `test_addon.py`, and `TestDebugPathAgainstAlloy`
  with the patched Alloy (`v1.23.0+alloylogs.3`), with and without `use_incoming_timestamp`: `api` (push and raw) and
  `syslog`, ten made-up lines, all joined or dropped by the expected rule, none differs.
- Not run: `loki.source.journal`, HA, arm64. Against the real Alloy also not: a refused source stream, a reload, eviction.
- Record answers after about 2 s (about 1 s for the sources, then 1 s for the steps).

For tasks 74 and 75:
- State: `path` = `{sources, components: [{component, rulesOf?, rules, unknown?, error?}], chains, ends}` (`unknown`: the
  first rule which cannot be replayed); `sourceErrors` = `[{component, error}]`, with every request.
- Entry: `arrived`, `source?`, `dropped?: {component, rule}`, `differs?`, `noRules?` ("the source applied no rules").
  Without steps `last` is empty and `steps` 0.
- `lines/<id>`: `rules` only for a line with a source message; `component` is the one which runs the rules.

Known limits:
- A line read between the subscriptions of its source and of the steps (about 1 s after Record) has no steps and looks
  "not arrived".
- A rule with `sys.env` is replayed with the environment of alloy-graph, not of Alloy; a difference would show as
  `differs`.
- A newline-framed syslog listener gives a connection's last message out only with the next one or at its close (seen in
  the test).

## Definition of Done
- [x] Code and tests green, the run with the real Alloy done.
- [x] `00-index.md` and `HANDOFF.md` updated.
