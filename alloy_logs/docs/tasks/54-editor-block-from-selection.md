# 54 — A block from a selection in a line

**Goal:** select a piece of a sample line and add it as a block. It replaces "From a sample line" of task 50. Needs 53.

## Scope
- A selection inside a line offers: **this text**, **a number** (digits only), **a word** (no spaces), **any text**.
  The block goes after the selected one, else at the end of the chain.
- A selection from the very start of the line into an empty chain also adds the line start.
- Remove "From a sample line" (`sample-line.ts` UI), `model/sample.ts` and `50-check/`; move what is still used.
- Out: a whole chain guessed from a line.

## Constraints
- As task 53.

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- Tests: the block of each choice, escaping, the regex matches the line it was taken from.
- A browser check in `docs/tasks/54-check/`: select by mouse, light, dark, 390 px. Not verifiable here: selecting by
  touch (the user tries it on the phone).

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.
