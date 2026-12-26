# 56 — The selector in the editor

**Goal:** the `selector` of `stage.match` is edited in the same popup; the builder of task 49 is removed. Needs 55.

## Scope
- A pencil suffix on `selector`. Dialog: label conditions (`=`, `!=`, `=~`, `!~`) and line conditions (`|=`, `!=`,
  `|~`, `!~`), all must hold, each line condition a chain of blocks; sample lines and matching as in 53 and 54.
- `model/selector.ts`: keep the parser, the source text of untouched conditions and label conditions; remove the forms
  "words", "starts with" and "contains without case" (blocks say the same). A condition of one plain text block is
  written as `|=` / `!=`, anything else as `|~` / `!~`.
- A selector the parser does not read (`or`, `ip()`, a label filter): the dialog shows it as text and says why.
- The check of a missing label condition stays.
- Remove `selector-builder.ts` and `49-check/`.
- Out: label values offered from the live system.

## Constraints
- As task 53. Backticks stay where they can (task 49).

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- Tests of the selector kept and adjusted; `ALLOY_CONFIG_DIR=<folder> npm test`: every real selector unchanged.
- A browser check in `docs/tasks/56-check/`, light, dark, 390 px, save through `alloy validate`. Screenshots.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.
