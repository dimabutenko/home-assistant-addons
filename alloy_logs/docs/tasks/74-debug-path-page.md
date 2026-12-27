# 74 — Debugger: the path in the model and view B

**Goal:** in the stepper the user walks a line from the source through the rules into the stages, and sees the lines the
rules dropped (`70-debug-path.md`, "Page").

## Scope
`web/src/model/debug.ts` (steps before `Input`, the endings), `web/src/debug.ts` (list, tree, IN/OUT and labels table of a
rule, "Open in editor" of the rules component), styles; tests.

## Constraints
Angular Material, CSP, light and dark, usable on a phone. Without a path the page looks as now. View A shows the chain
from `Input` as now until task 75.

## Verification
`npm test && npm run build`; a `74-check` behind the CSP with the patched Alloy and made-up lines (`api`, `syslog`):
record, a dropped line, stepping through rules into stages, several lines; no CSP violation, 390 px.

## Definition of Done
- [ ] Code, tests and the check green; the user has been offered the running page.
- [ ] `00-index.md` and `HANDOFF.md` updated.
