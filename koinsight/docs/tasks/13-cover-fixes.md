# 13 — Cover upload and cover download fixes

## Goal
- Uploading a cover does not close the browser tab (upstream issue #13).
- A failed cover download from Open Library keeps the stored cover.

## Scope
- Fork: `apps/web` (upload form) and `apps/server` (`open-library`), with a server test. No database
  or plugin change.
- The old cover is deleted only after the new one was downloaded; a missing cover is an error
  (`default=false`), not a blank image.

## Not included
- #102 (plugin crash on a Kobo): the user has no Kobo; fix it if it happens on their reader.
- #116 (`timestamp` for the Calibre plugin): not used.

## Verification
- `npm run build`, type check (no new errors), `npm test --workspace=server`.
- Upload a cover in a headless browser: the page stays.
- Not verified here: a download from the real Open Library, Home Assistant.

## Definition of Done
- Small commit in the fork; index, `HANDOFF.md`, `docs/upstream-issues.md` updated.
