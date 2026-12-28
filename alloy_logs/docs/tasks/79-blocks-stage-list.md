# 79 — Reusable blocks: cards in the stage list

**Goal:** the process page shows a `stage.use` as one card (mockup 1).

## Scope
- `web/src/model/`: definitions, the `Stage` subclass of `stage.use` and its slots.
- A card: `Block` tag, title, values. It opens to the expanded stages (read only) and the slots, where own stages are
  added, edited, moved and removed as stages elsewhere. `Detach` puts the expanded text in its place.
- The card shows the dropped lines of the stages inside it.

## Constraints
The existing page, pending changes and save flow; no second editor. A process without blocks looks and saves exactly as
before. A missing definition or a bad value: the card with the error, its text editable.

## Verification
`npm test` (move and delete a block; own stages in slots; detach; undo gives the original bytes), `npm run build`, a browser
check `docs/tasks/79-check/` behind the CSP: light, dark, 390 px.

## Definition of Done
- [x] Code, tests and check green.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `npm test` (195 pass, 2 skipped: no `ALLOY_CONFIG_DIR`), `npm run build`, `tests/test_addon.py` pass. `79-check` in
  headless Edge behind the CSP, light and dark: no violation, no overflow at 390 px; its saves ran `alloy validate` of
  the stock Alloy. Console: the expected 422 of the missing block. The patched Alloy, the image and HA not run.
- Values are read only here (their form is task 80); the text of a place is edited as before.
- A slot that the file does not have is written with its first own stage; a slot emptied in the file stays as `slot {}`.
- Detach is a pending change: each top-level stage of the expansion becomes a new stage, its inner stages are listed
  after the save.
