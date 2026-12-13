# 18 — Expected finish date of a book

## Goal
The book page of a book being read shows about when it will be finished at the recent pace.

## Scope
- Fork: web, server only if the data sent is not enough. Idea of the user's list, not from upstream.
- Pace: pages of position gained per calendar day over the recent days (window to be set in the spec
  work, days without reading included). Pages counted as the progress of task 09 counts them.
- Nothing is shown for a finished book, or with too little or too old data.
- No database or plugin change. Fits a phone.

## Verification
- `npm run build`, type check, `npm test --workspace=server`; edge cases (one day of data, long
  pause, backwards jump, finished); headless browser at phone and desktop width.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
