# 57 — The "?" inside the fields

**Goal:** the hint button of a form field is a suffix inside the outlined field, beside the pencil (request of the user,
with a screenshot of a Material outlined field with a suffix icon).

## Scope
- Every `mat-form-field` of the forms that has an `app-help` beside it (`inputs.ts`, `add.ts`, `forms.ts`,
  `stage-panel.ts`): text, textarea, select, chips. Order: pencil, then `?`.
- Controls without a field (slide toggle, checkbox, map rows, card and block headings, the panel heading) keep the
  button where it is.
- The tooltip still opens by click, tap and focus; a click on the button does not open the select or move the cursor.

## Constraints
- Angular Material `matSuffix`; no new dependency; the field stays readable at 390 px.

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- A browser check in `docs/tasks/57-check/`: each kind of field, a disabled field (the hint still opens), keyboard,
  light, dark, 390 px. Screenshots.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.
