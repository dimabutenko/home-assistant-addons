# 80 — Reusable blocks: add a place and edit its values

**Goal:** **Add → Blocks** makes a `stage.use` from a form, and the panel of a place edits its values (mockup 3).

## Scope
A field per parameter with its label: text, number, the existing regex window for a regex, the selector window for a
selector, a switch for a switch parameter. An empty optional value removes the attribute.

## Constraints
The existing add, form and save flow. A form edits the text, it never regenerates it. The general rules of a pipeline are
not changed by the page (`ARCHITECTURE.md`, marker label).

## Verification
`npm test`, `npm run build`, `docs/tasks/80-check/`: add, edit, switch an optional stage off and on, save against a
temporary folder, `alloy validate` passes on the expansion; light, dark, 390 px, no CSP violation.

## Definition of Done
- [ ] Code, tests and check green; `DOCS.md` describes `stage.use` and the definition format.
- [ ] `00-index.md` and `HANDOFF.md` updated.
