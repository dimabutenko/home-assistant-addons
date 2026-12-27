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
- [ ] Code, tests and the check green (done); the user has seen the page (not yet).
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-27)
- `web/src/model/debug.ts` (`lineGroups`), `model/debug-flow.ts` (`pathNodes`, `rulePath`, `ruleStep`; `flowLayout` takes
  the cards before the input), `debug-flow.ts`, `debug.ts`, styles; tests of the models.
- Passed on Windows: `npm test`, `npm run build`, `test_addon.py`, `75-check` (patched Alloy, `api` and `syslog`, made-up
  lines, 20 rules and 50 stages, behind the CSP, headless Edge, light, dark, 390 px; no CSP violation, the only console
  message is the `favicon.ico` 404), and again `67-check` and `68-check`.
- Not run: `66-check`, `74-check`, `go test` (no Go change), `loki.source.journal`, HA, arm64, touch, a real phone.
- The panels of a step of the path: the line with the labels before and after; above them the text of the rule and
  "Open in editor". The notes on failed source streams and on the end of the path are on the `Source` card.
- With several chains and no line with a known source, only the rules every chain has are shown; with `api` and `syslog`
  that is the `Source` card alone.
- Fixed on the way, both also in view A before this task: a frame (also of an open match) got scrollbars from its ports;
  the focus of a card outside of the view scrolled the canvas, which the view computation does not know.

