# 97 — The debugger keeps only the stepper; step buttons are icons

**Goal:** the debugger page has one view, the former view B (stepper); the step buttons of its toolbar show icons only.
Decided by the user, 2026-12-30.

## Scope
- Remove view A (flow): `web/src/debug-flow.ts`, `web/src/model/debug-flow.ts` and its test, the view toggle and the stored
  choice, its styles, and what only it used (`lineGroups`). `counts` moves to `model/debug.ts`.
- First, Back, Step, Next change, Next breakpoint: icon buttons with `aria-label` and a tooltip with the name (and key).
- `ARCHITECTURE.md`, `DOCS.md`. Out: backend, release (version, `CHANGELOG.md`), push.

## Constraints
- No new dependency; own inline SVG icons (`web/src/icon.ts`). `@foblex/flow` stays for the pipeline graph.

## Verification
- In `web/`: `npm test && npm run build`; `python tests/test_addon.py`.
- The page in a browser on recorded data: the tree, the stage, the line list, the five icons; a phone width.

## Definition of Done
- Checks pass; index and `HANDOFF.md` updated.
