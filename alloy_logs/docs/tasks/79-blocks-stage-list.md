# 79 — Reusable blocks: cards in the stage list

**Goal:** the process page shows a place of a block as one card (mockup 1).

## Scope
- A card: `Block` tag, title, parameter values, `Changed by hand` with the difference. It opens to the ordinary stages
  and the slots. Own stages in slots are added, edited, moved and removed as stages elsewhere.
- The whole block is moved and deleted as one item, markers included (`chain.ts`).
- The stages of the template are read-only inside a place; `Detach` removes the markers and makes them ordinary.
- The comment field of a stage neither shows nor loses a marker line.

## Constraints
The existing page, pending changes and save flow; no second editor. A process without markers looks and saves exactly as
before (byte for byte). Broken markers or a missing definition: ordinary stages with a warning.

## Verification
`npm test` (chain: move and delete of a block of one and of several stages; undo gives the original bytes), `npm run
build`, a browser check `docs/tasks/79-check/` behind the CSP: light, dark, 390 px.

## Definition of Done
- [ ] Code, tests and check green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
