# 48 — Forms: components, rules, add block, text and review

**Goal:** every other form of the page has the look of task 47.

## Scope
- Panel of a component (`panel.ts`), of a rule (`rule-panel.ts`), add block (`add.ts`), connect / disconnect /
  delete (`change.ts`), the text editor (`forms.ts`), the review with the diff (`save.ts`), the settings of a
  `loki.process`.
- Same head, cards, pinned footer and separate Delete; groups for the fields of the sources, `loki.write`, relabel
  components and rules, with the test of task 47 extended to them.
- Look through each form in turn for leftovers of the old look (reference checkboxes, map tables, type tiles).
- Out: the graph, the lists of stages and rules, a release.

## Constraints
As task 47.

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- `docs/tasks/41-check/`, `42-check/`, `44-check/` updated to the new controls and run (fresh work folders; see each
  spec), light, dark, 390 px, no CSP violation.
- Screenshots of one form of each kind.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.

## As built (2026-12-26)
- As specified; `ARCHITECTURE.md`, "Built in task 48". No new dependency (`mat-list` is part of `@angular/material`),
  backend unchanged. The comment of every form, a text one too, is a card.
- Nested blocks (`listener`, `endpoint`, ...) stay one card each, without groups.
- `Form | Code` is hidden under unsaved input, in the stage panel too.
- Run on Windows: `web` 113 tests and build (1.40 MB, 280 kB transferred), `tests/test_addon.py`; in headless Edge
  `41-check` (light), `42-check` (light, dark, read-only), `43-check` (light), `44-check` (light, dark, read-only), 390 px
  included; no CSP violation; `favicon.ico` 404 and the expected 409 and 422. `43-check` and `42-check` light were
  repeated after the last change. Screenshots of each kind of form, light and dark.
- The scripts 41 and 42 were stale since task 43 (a processor or relabel tile opens its page): they now go through
  `Settings`, and the selectors of the nested blocks of task 47 are fixed.
- Not verified: on HA, touch, a screen reader, the peak memory of the build.
