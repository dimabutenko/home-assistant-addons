# 19 — Daily reading goal

## Goal
The books page shows a ring with today's reading time against a goal in minutes.

## Scope
- Fork: web. Do after task 17 (same notion of "a day").
- The goal is set in the web UI and kept in the browser (no database change), so each device of the
  user has its own; off until set.
- No plugin change. Fits a phone.

## Verification
- `npm run build`, type check, `npm test --workspace=server`; headless browser: unset, partly done,
  exceeded, phone and desktop width.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
