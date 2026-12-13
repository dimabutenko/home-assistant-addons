# 19 — Daily reading goal

## Goal
The books page shows a ring with today's reading time against a goal in minutes.

## Scope
- Fork: server and web. Do after task 17 (same notion of "a day").
- One goal for all devices (user, 2026-12-13): set in the web UI, stored on the server (a new table,
  so a migration; ingress listener only); off until set.
- Going back to the previous version then needs the add-on backup: say so in the CHANGELOG.
- No plugin change. Fits a phone.

## Verification
- `npm run build`, type check, `npm test --workspace=server`; the migration on a database of the previous version; headless browser: unset, partly done,
  exceeded, phone and desktop width.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
