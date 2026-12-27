# 75 — Debugger: the path in view A

**Goal:** the flow begins with the source and the rules of the line (`70-debug-path.md`, "Page").

## Scope
`web/src/model/debug-flow.ts`, `web/src/debug-flow.ts`, styles; tests. A `Source` card, one group per rules component with
a card per rule, then `Input` and the stages. With several sources the current line's one; without a path as now.

## Constraints
The layout rules of `ARCHITECTURE.md` "Debugger" (no dagre, one middle line, the view follows the current card).

## Verification
`npm test && npm run build`; a `75-check` behind the CSP: light, dark, 390 px, a chain of 20 rules and 50 stages; no CSP
violation.

## Definition of Done
- [ ] Code, tests and the check green; the user has seen the page.
- [ ] `00-index.md` and `HANDOFF.md` updated.
