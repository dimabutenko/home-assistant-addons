# 81 — Reusable blocks: make a block from stages

**Goal:** a definition is made from selected stages, and the equal places get its marker (mockup 2).

## Scope
- Select consecutive sibling stages of one place; the page lists the others of the same process with the same stage types
  and the values which differ. Those are offered as parameters, with a name, a label, and "optional".
- Stages which only some places have can be left to two kinds of slot or made optional.
- Review: the new `blocks/<id>.stages` and the diff of the pipeline, which adds comment lines only. One save.

## Constraints
A place is marked only if it matches the definition exactly (model of task 78); the rest is listed with its first
difference and left alone. Stage text is not rewritten.

## Verification
`npm test` (finding and suggesting), `docs/tasks/81-check/`: a made-up pipeline with equal, differing and nearly equal
places; the saved diff has only comment lines; light, dark, 390 px. On a local copy of the user's files (not committed):
how many places are found, `alloy validate` passes, the diff has only comment lines.

## Definition of Done
- [ ] Code, tests and check green; the counts on the copy written down here.
- [ ] `00-index.md` and `HANDOFF.md` updated.
