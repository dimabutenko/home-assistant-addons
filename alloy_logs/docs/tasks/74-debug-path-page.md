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
- [x] Code, tests and the check green; the user has been offered the running page.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-27)
- `web/src/model/debug.ts` (endings of lines without steps, `ruleGroups`, `walkRules`), `debug.ts`, `debug-data.ts`,
  `app.ts` (`#/rules/<id>/<n>` opens a rule); tests in `model/debug.test.ts`.
- Passed on Windows: `npm test`, `npm run build`, `test_addon.py`, `74-check` (patched Alloy, `api` and `syslog`,
  made-up lines, behind the CSP, headless Edge, light, dark, 390 px) and again `66-check` and `68-check`.
- Not run: `67-check`, `loki.source.journal`, HA, arm64, touch, a real phone. In the check no line differed, lacked a
  source message or a replayable rule: those marks are tested in the model only.
- Beyond the spec: a group whose rules are in another component says which; the path also lists failed source streams.
- With a path, First and Home go to `Source`. View A is unchanged; a line dropped by a rule is "not reached" there.
