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
- [ ] Code, tests and check green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
