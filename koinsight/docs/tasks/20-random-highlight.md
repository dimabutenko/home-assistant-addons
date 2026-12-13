# 20 — A random highlight on the books page

## Goal
The books page shows one of the user's highlights with its book, and a button for another one.

## Scope
- Fork: server and web. Ingress listener only. Deleted annotations and hidden books are left out.
- Nothing is shown when there are no highlights. The block can be hidden (kept in the browser).
- No database or plugin change. Long quotes and words fit a phone.

## Verification
- `npm run build`, type check, `npm test --workspace=server` (what is left out, no highlights);
  headless browser at phone and desktop width.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
