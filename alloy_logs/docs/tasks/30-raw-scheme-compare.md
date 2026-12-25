# 30 — Raw fields scheme: generate and compare

**Dropped by the user (2026-12-25), do not implement.** See `ARCHITECTURE.md`, "Raw source fields".

**Goal:** for a source (`loki.source.journal`, `.syslog`, `.api`) the backend builds the changed config that exposes the raw
fields, and proves that the entries reaching the old receivers are the same as before. Nothing is saved.

## Scope
The changed wiring:

    source (rules + marker label + labelmap __<kind>_(.*) -> raw_$1)
      +-> probe: loki.process without outputs (shows raw_*)
      +-> strip: labeldrop raw_.* -> remove the marker -> the old receivers

- A generator of the changed files (pure text change, reversible to the exact old bytes).
- A comparison: a temporary Alloy runs the old and the new wiring over the same input; line, labels, structured metadata
  and timestamp of every entry must match. A difference, a missing entry or too few entries is a failure with its reason.
- An endpoint that returns the file changes and the comparison result.
- Out: saving, removing, auto-off (31), the page and the line picker (32).

## Constraints
- **The live pipeline, its ports, its positions and its Loki are not touched**; the temporary Alloy has no output to outside.
- Journal: the input is the real journal. Syslog and push: their ports belong to the live Alloy, so the input is generated
  test messages sent to free localhost ports, including one that gets no label from the rules.
- The limits of `backend/dryrun.go` apply (one run at a time, memory check, timeout, `oom_score_adj`, clean environment).
- The marker is needed because `loki.relabel` drops an entry that has no labels left.

## To find out first
- How to collect every entry of the temporary Alloy without a race (live debugging attaches after the start).
- What `loki.source.journal` does with an entry that has no labels after `relabel_rules` (the added labels could keep an
  entry that is dropped today).
- What happens when the rules have `labelkeep`/`labeldrop`, or the source has no `relabel_rules`.

## Verification
`go vet ./... && go test ./...`, against a local Alloy 1.23.0 for syslog and push, including a broken scheme that the
comparison must catch. Windows has no journal: the journal case can only be run on HA.

## Definition of Done
- [ ] Checks green; version and CHANGELOG updated.
- [ ] Committed; `00-index.md` and `HANDOFF.md` updated.
- [ ] The comparison matched on HA for the user's three sources. Until then nothing may save the changed wiring.
