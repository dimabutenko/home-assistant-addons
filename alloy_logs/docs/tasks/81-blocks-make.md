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
- [x] Code, tests and check green; the counts on the copy written down here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `npm test` (206 pass, 2 skipped: no `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py` pass. A type error of
  `use.test.ts` left by task 80 made `npm test` fail; fixed in its own commit.
- `81-check` in headless Edge behind the CSP, light and dark: equal, differing and nearly equal places, a slot, the save
  into a folder without `blocks/`, no violation, no overflow at 390 px; the expansion before and after is the same and
  passes `alloy validate` (stock Alloy).
- `81-check/real.mjs` on a copy of the files of HA (0.34.0, read through ingress, not committed): 1460 samples of 1 to 3
  stages, with and without slots, none failed. `journal`: 23 `stage.match` with `stage.multiline`; one match as the
  sample gives at best 19 places, 13 equal (15 parameters) without slots and 25 places, 25 equal (8 parameters, 6 slot
  positions) with all slots; a place may lack the multiline stage itself. `push` and `syslog`: 13 places, 13 equal (3
  parameters, 2 slots). The best block of each process saved on the copy: `alloy validate` passes on the expansion and it
  equals the one before the saves.
- Not run: the patched Alloy, the image, HA. The user has not seen the panel.
