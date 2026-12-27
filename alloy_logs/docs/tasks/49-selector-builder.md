# 49 — Selector builder of stage.match

**Goal:** the `selector` of a `stage.match` is read and written as fields: label conditions, line conditions, words and
beginnings of lines. A selector that is not edited in the builder is not changed by a single character.

Mockup (drawn by hand, not Material, its controls not tried by hand):
https://claude.ai/artifact/8xwhXXFeKCansGMdgv8NUi. The "From a sample line" part of it is task 50.

## Scope
- `web/src/model/selector.ts` (+ test), no Angular: LogQL selector text ⇄ `{label conditions, line conditions}`.
- A builder component in the card `Which lines` of the stage form; the fields stack in the side panel. The `selector`
  text field stays below it and stays editable; the two follow each other.
- Label conditions: `=`, `!=`, `=~`, `!~`, **is one of**, **is none of** (chips; `=~` / `!~` over a top-level `|`).
- Line conditions, all must hold: contains, does not contain (`|=`, `!=`); any of the words, none of the words (chips;
  `(?i)\b(a|b)\b`, toggles `whole words`, `ignore case`); matches, does not match regex (`|~`, `!~`); matches, does not
  match pattern (`|>`, `!>`, only if the check below passes); **starts with any of**, **does not start with any of**
  (one field per variant; `^(a|b)`, one variant without the group).
- Reading back: a form is offered only when writing it gives the same regex. Anything else is shown as matches regex.
  Examples: `^a|^b|\nTraceback ` stays a regex; `(a|b)` without `(?i)` and `\b` stays a regex.
- Anything else in the selector (`ip(...)`, `or`, a label filter, a syntax error): no builder, one sentence that says so,
  the text field only.
- Chips and variants are pieces of regex and are written as typed; a hint says so. Plain text of contains is not regex;
  with `ignore case` it is escaped into `(?i)...`.
- Out: a sample line (task 50), `stage.drop` `expression`, checking lines against the selector, the backend, a release.

## Constraints
- Angular Material, the look of task 47; no new dependency (own parser, not `@grafana/lezer-logql`).
- Round trip: an untouched condition keeps its own source text (escapes such as `\u203a` too); an edit rewrites only
  the edited condition. A selector written in backticks in the Alloy file stays in backticks when it can.
- The CSP and URL rules of `CLAUDE.md`.
- No lines, names or selectors of the user's own configuration in the repository; test data is made up.

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- Model tests: every operator and form, quoting in both LogQL and Alloy strings, the cases that fall back to text, and
  an unchanged round trip.
- `ALLOY_CONFIG_DIR=<folder> npm test` reads every `selector` of real files (to be added to the test): each one parses
  and is written back unchanged.
- With the Alloy of the pinned tag, or in the source of its Loki version: which line filters `stage.match` accepts
  (`|>`, `!>` in particular). Offer only those; record the answer in `ARCHITECTURE.md`. State it if this cannot run.
- A browser check in `docs/tasks/49-check/` (as `43-check`): edit through the builder and through the text, light, dark,
  390 px, no CSP violation. Screenshots of the builder.

## As built
- Line filters: `|>` and `!>` are refused by `stage.match`, so pattern conditions are not offered (`ARCHITECTURE.md`,
  "Selector builder").
- A `selector` without a label condition has a problem under the field and cannot be applied: Alloy refuses it.
- **is one of** with a single value is written as `=~` and reopens as `=~`. **any of the words** with both toggles off
  is written as `(a|b)` and reopens as matches regex.
- Chips of the builder are added by Enter only: a comma is a part of a regex.
- Checks on Windows, 2026-12-26: `web` 125 tests (148 selectors of real files parse and are written back unchanged) and
  build, `tests/test_addon.py`, `49-check` in headless Edge (light, dark, 390 px, save through `alloy validate` v1.23.0,
  no CSP violation). Not verified: on HA, touch, a screen reader.
- Run: `sh ../43-check/serve.sh ./config <work folder>`, then `node check.mjs <work folder> [dark]`.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.
