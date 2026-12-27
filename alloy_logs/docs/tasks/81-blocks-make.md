# 81 — Reusable blocks: make a block from stages

**Goal:** a definition is made from selected stages, and the places like them become `stage.use` (mockup 2).

## Scope
- Select consecutive sibling stages of one place; the page lists similar places of the same `loki.process` and the values
  which differ. Those are offered as parameters with a name, a label and "optional"; extra stages can go to slots.
- Review: the new `blocks/<id>.stages` and the diff of the pipeline. One save.

## Constraints
- A place is replaced only if its expansion is **equal** to its stages now (type, attributes, inner blocks; comments and
  layout aside), checked with `POST /api/expand`. The rest is listed with the first difference and left alone.
- Comments inside a replaced place are lost, except those of slot stages: the review shows them before the save.

## Verification
`npm test` (finding and suggesting), `docs/tasks/81-check/`: equal, differing and nearly equal made-up places; the stages
Alloy runs are the same before and after; light, dark, 390 px. On a local copy of the user's files (not committed): how
many places are found, the same equality, `alloy validate` passes.

## Definition of Done
- [ ] Code, tests and check green; the counts on the copy written down here.
- [ ] `00-index.md` and `HANDOFF.md` updated.
