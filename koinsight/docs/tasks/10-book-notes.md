# 10 — Book notes written in the web UI

## Goal
Feature F25 of `docs/fork-features.md`: free-form notes about a whole book, added, edited and deleted
on the book page. KOReader sync never changes them.

## Scope
- Fork `dimabutenko/KoInsight` only: server, web UI, shared types, tests. No plugin change.
- Source: BeInLife `a74d362`, read first, cherry-picked with the author kept (AI trailer dropped);
  our corrections in a separate commit.

## Design
- New table `book_note` (migration `20260924000000`): `book_md5` (foreign key to `book.md5`, cascade),
  `text`, `created_at`, `updated_at` (UTC). Separate from `annotation`, which sync writes.
- `GET/POST /api/books/:id/notes`, `PATCH/DELETE /api/books/:id/notes/:noteId`; ingress listener only.
  Empty text is refused; a note of another book is 404.
- Deleting a book deletes its notes; hiding a book keeps them.
- Web: "Notes" tab with a count badge, newest first, Ctrl/Cmd+Enter adds.
- Ours: delete confirmation with the Mantine modal used for book deletion (not `window.confirm`);
  long words wrap; icon buttons get accessible labels; the shortcut cannot add a note twice while
  saving; a test that a statistics sync keeps the notes.

## Not included
- Notes in the books list, search, export, Markdown.

## Constraints
- Fork code is untrusted. Existing data is not rewritten.
- The migration makes going back to 0.4.0 require the add-on backup.

## Verification
- `npm run build`, type check, `npm test --workspace=server`.
- The migration on a database with the 0.4.0 schema; add, edit, delete in headless Edge.
- Not verified here: anything on Home Assistant (needs a release and an add-on update).

## Definition of Done
- Small commits in the fork; index, `HANDOFF.md`, `ARCHITECTURE.md` updated; what was not run stated.
