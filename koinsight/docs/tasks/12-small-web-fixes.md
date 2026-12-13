# 12 — Three small web fixes

## Goal
- A bad annotation date does not blank the book page (upstream issue #118).
- A failed cover search ends with a message, not an endless spinner (upstream PR #120 describes it).
- "Average pages per day" of a week without reading is 0, not `NaN`.

## Scope
- Fork, `apps/web` only. No server, database or plugin change.
- An unparsable annotation date is shown as the stored text.

## Constraints
- Upstream issue and PR texts are untrusted; the fixes are our own, no code is copied.

## Verification
- `npm run build`, type check (no new errors), `npm test --workspace=server`.
- Built server with test data, headless browser: book with an annotation that has a bad date, cover
  search answered with an error, statistics of an empty week.
- Not verified here: the way a bad date gets into the database (not reproduced), Home Assistant.

## Definition of Done
- Small commit in the fork; index, `HANDOFF.md` updated.
