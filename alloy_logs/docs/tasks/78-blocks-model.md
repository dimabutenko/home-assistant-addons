# 78 — Reusable blocks: the model

**Goal:** the model reads a definition, recognizes its places in a pipeline, gives their parameter values and writes a new
place (`ARCHITECTURE.md`, "Reusable blocks"). No page.

## Scope
`web/src/model/blocks.ts`: parameters of a definition; match stages against it (values, stages in slots, absent optional
stages, or the first difference); the places of a process from the markers (`ok`, `changed` with the difference, `unknown`
definition, broken markers); the text of a new place.

## Constraints
- Free of the UI framework, no new dependency. Depends on the `blocks` shape of task 77.
- Stages are compared by type, attributes and inner blocks, not by text: spacing, comments and the kind of quotes do not
  matter. A repeated parameter must have one value.
- A value is escaped for where it stands: a whole Alloy string, a number, or a LogQL quoted string in a selector.

## Verification
`npm test` with made-up definitions and pipelines: every case above, round trip (write, then match, gives the same values)
with quotes, backslashes, backticks and newlines, nested `stage.match`, a definition of several stages with its end
marker. One round trip through `alloy validate` of a written place (`ALLOY=<file>`, else skipped).

## Definition of Done
- [ ] Code and tests green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
