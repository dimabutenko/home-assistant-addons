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

## Definition of Done
- [ ] Code and tests green, the differential test run on Windows.
- [ ] `00-index.md` and `HANDOFF.md` updated.
