# 16 — Export highlights and notes to Markdown

## Goal
Highlights, their comments and book notes can be downloaded as Markdown (upstream issue #101).

## Scope
- Fork: server and web. One `.md` file for a book (from the book page) and one for all books.
- Per book: title, authors, book notes, then highlights in page order with chapter, page, date and
  comment. Deleted annotations are left out.
- Ingress listener only. File names safe for non-Latin titles. The download must work under the
  ingress path and in the Home Assistant app (the latter can only be checked by the user).
- No database or plugin change.

## Verification
- `npm run build`, type check, `npm test --workspace=server` (content, escaping, Cyrillic title);
  download in a headless browser.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
