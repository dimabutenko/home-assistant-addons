# 15 — Edit title, authors and series of a book

## Goal
A book that arrived with a bad name can be corrected in the web UI (upstream issues #49, #21).

## Scope
- Fork: server and web. A form on the book page ("Manage data").
- A statistics sync inserts books with `onConflict('md5').ignore()`, so an edit stays: no override
  columns are needed. Keep a test that proves it.
- An empty title is refused; empty authors or series are stored the way a sync stores a missing value
  (check before writing).
- No database or plugin change. The reader's files are not changed.

## Verification
- `npm run build`, type check, `npm test --workspace=server` (edit, then sync); form in a headless
  browser at phone and desktop width.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
