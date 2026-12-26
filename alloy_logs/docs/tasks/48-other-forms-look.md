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
