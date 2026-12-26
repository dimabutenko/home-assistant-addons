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

## As built (2026-12-27)
- The pencil in `selector` opens `web/src/selector-editor.ts`; `selector-builder.ts` and `49-check/` are removed. The
  blocks of the regex window moved to `web/src/regex-blocks.ts`, one per line condition. Backend unchanged, no new
  dependency.
- Under each chain its `Regex` text field: blocks that are not readable are edited there. The whole selector is edited
  in `Result` below.
- A line shows **passes** or not, and for each condition that fails it, why. A selected piece goes to the condition used
  last (highlighted border); with no line condition it makes the first one.
- Checks on Windows: `npm test` (155 and 2 skipped; 157 with `ALLOY_CONFIG_DIR`: 150 real selectors read and written
  back unchanged), `npm run build`, `tests/test_addon.py`, `52-check` to `56-check` (`56-check`: light, dark, 390 px, a
  save through `alloy validate`, no CSP violation; the only console error is a 404 of `favicon.ico` in the test server).
  Not verified: on HA, touch, a screen reader.
