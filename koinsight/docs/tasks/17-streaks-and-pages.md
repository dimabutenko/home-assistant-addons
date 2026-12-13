# 17 — Reading streaks and pages per day, week, month

## Goal
The statistics page shows the current and the longest run of days with reading, and pages next to
reading time (upstream issues #47, #48).

## Scope
- Fork: web, server only if the numbers cannot be derived from the data already sent. Look at dannoh
  `b885215` `81fd213` `3effcc2` (F18, untrusted: read before taking; keep the author).
- A day counts if any reading happened on it; the current streak stays alive if the last such day is
  today or yesterday. State which time zone decides the day.
- Pages are counted the way the existing "Total pages read" and weekly figures count them
  (reference pages).
- Fits a phone. No database or plugin change.

## Verification
- `npm run build`, type check, `npm test --workspace=server`; streak edge cases (today, yesterday,
  gap, no data); statistics page in a headless browser at phone and desktop width.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
