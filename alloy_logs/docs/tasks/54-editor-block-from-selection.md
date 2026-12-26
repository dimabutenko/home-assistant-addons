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

## As built (2026-12-26)
- The selection is made in a checked line of the window (live or pasted); no new dependency, backend unchanged.
  `pickedOffers` and `addPicked` in `model/regex-edit.ts`, the selection and the buttons in `match-lines.ts`.
- Only the choices that match the selection are offered: **A number** for digits, **A word** without white space, **Any
  text** not across a new line (except in a whole value). The added block is selected, so the next piece follows it.
- No line start in a whole value (relabel), which is anchored anyway, nor inside a group.
- A raw expression has no blocks: nothing is offered.
- The offers have a place of fixed height under the lines: when they appeared in a new row, the window grew, moved the
  line under the mouse and spoilt the selection.
- Removed: `sample-line.ts`, `model/sample.ts` and its test, `50-check/`, the button of the selector builder.
- `docs/tasks/54-check/run.sh`: selects with mouse events in pasted lines, light, dark, 390 px; `52-check` and
  `53-check` passed again. A drag that ends near the edge of the window scrolls it, as in any scrolled area.
