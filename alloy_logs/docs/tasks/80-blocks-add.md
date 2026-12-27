# 80 — Reusable blocks: add a place and edit its values

**Goal:** **Add → Blocks** makes a new place from a form, and the panel of a place edits its values (mockup 3).

## Scope
A field per parameter with its label: text, number, the existing regex window for a regex, the selector window for a
selector, a switch for a parameter used only in `// if:`. Empty optional value: the stage is absent. A change of a value
rewrites only the stages which hold it; own stages stay.

## Constraints
The existing add, form and save flow. A form edits the text, it never regenerates it. The general rules of a pipeline
are not changed by the page: leaving a container out of them is the marker label of the definition (`ARCHITECTURE.md`).

## Verification
`npm test`, `npm run build`, `docs/tasks/80-check/`: add, edit, switch an optional stage off and on, save against a
temporary folder, `alloy validate` passes; light, dark, 390 px, no CSP violation.

## Definition of Done
- [ ] Code, tests and check green; `DOCS.md` describes the definition format.
- [ ] `00-index.md` and `HANDOFF.md` updated.
