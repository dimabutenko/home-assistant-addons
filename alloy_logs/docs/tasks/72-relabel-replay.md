# 72 — Replay of relabel rules

**Goal:** the backend computes what a chain of rule sets does to a label set, rule by rule, exactly as Alloy does
(`70-debug-path.md`, "Replay").

## Scope
`backend/relabel.go`: decoding the `rule` blocks of a component, the port of Prometheus's `relabel`, the result after each
rule and the rule which dropped. Two modes of a drop: stop (journal, api, `loki.relabel`), ignore (syslog). Tests in
`backend/relabel_test.go`. No route, no recorder change.

## Constraints
No new dependency; the Apache-2.0 notice of the copied code. A rule which cannot be decoded is a result, not an error.

## Verification
`go vet ./... && go test ./...`: every action, defaults, empty values (a label is removed), `labelmap` / `labeldrop` /
`labelkeep`, `hashmod`, invalid target names, a value of another component.
A differential test run with `ALLOY=<patched alloy.exe>`: made-up label sets through `loki.source.api` with rules and a
`loki.relabel`, `Mapped` and the input labels of the steps equal the replay.

## Results (2026-12-27)
- `backend/relabel.go`: `decodeRules` (one component), `replay` (a chain of `ruleSet`: component, kind, rules).
- Passed on Windows: `go vet`, `go test`, `test_addon.py`, and `TestRelabelAgainstAlloy` with the patched Alloy
  (`v1.23.0+alloylogs.3`): 300 made-up lines, 69 in the stages, the others dropped by four rules; `Mapped`, the drops and
  the labels at the input of the steps equal the replay.
- Not run against Alloy: `loki.source.syslog` and `.journal`, the drop for having no labels left (read in the source,
  unit tests only), a `labelmap` collision.
- Beyond the spec: Alloy also drops an entry without labels (journal: none but `__`; api: none at all; `loki.relabel`:
  an empty result; syslog: never). `replay` does the same and names it rule `0`, so it takes a kind per set instead of the
  two modes.
- `go.mod` has four more indirect requirements (`blang/semver`, `ohler55/ojg`, `yaml.v3`, and `check.v1` in `go.sum`):
  they belong to `syntax/vm`. No new direct dependency.

## Definition of Done
- [x] Code and tests green, the differential test run on Windows.
- [x] `00-index.md` and `HANDOFF.md` updated.
