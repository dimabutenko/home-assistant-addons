# 18 — Expected finish date of a book

## Goal
The book page of a book being read shows about when it will be finished at the recent pace.

## Scope
- Fork: web, server only if the data sent is not enough. Idea of the user's list, not from upstream.
- Pace: pages of position gained per calendar day over the recent days (window to be set in the spec
  work, days without reading included). Pages counted as the progress of task 09 counts them.
- Nothing is shown for a finished book, or with too little or too old data.
- No database or plugin change. Fits a phone.

## Rules (set 2026-12-13)
- Computed in the browser from the page stats of the book; the browser's time zone decides the day.
- Position: page / total pages of a session; the current one is that of the latest session.
- Window: the last 14 days, today included. Gain: current position minus the position of the
  latest session before the window, or, for a book started within it, where its first session began.
- Days: 14, or the days since the first session if the book was started within the window.
- Nothing is shown when: the status is not `reading`; fewer than 2 days with reading in the window;
  no reading in the last 7 days; no gain (also a jump backwards); the end is reached; the date is
  more than a year away.

## Verification
- `npm run build`, type check, `npm test --workspace=server`; edge cases (one day of data, long
  pause, backwards jump, finished); headless browser at phone and desktop width.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
