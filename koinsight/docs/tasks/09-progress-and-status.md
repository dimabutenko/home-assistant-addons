# 09 — Several devices, same progress everywhere, reading/read status

## Goal
Feature F3 of `docs/fork-features.md` (includes F4): the books list, the book page and the statistics
show the same progress, also for a book read on several devices; a book is "reading" or "read", with a
manual override.

## Scope
- Fork `dimabutenko/KoInsight` only: server, web UI, shared types, tests. No plugin change.
- Source: mdavilag `966bba9`, `de17e4a`, `0920872`, `ba744b9`, read first, cherry-picked with the
  author kept; our corrections in separate commits.

## Design
- Progress is the position of the latest reading session of any device (greatest `start_time`), not the
  number of distinct pages recorded.
- Devices have different page counts, so the position is taken as `page / total_pages` of that session
  and only then scaled to the page count of the book (reference pages, else the largest device).
  (Ours: the source scales only when reference pages are set.)
- Status is `read` when any session reached the last page of its own page count (one page of slack),
  else `reading`. A manual status wins; "Automatic" clears it. New nullable column
  `book.status_override` (migration); `PUT /api/books/:id/status`, ingress listener only.
- Web: status badge, status filter and progress/status sorting on the books list, status selector in
  "Manage data".
- "Total pages read" on the statistics page: position of each book; a book with status `read` counts
  in full, so that reading it again does not lower the total. (Ours.)
- Calendar page ranges: inclusive page numbers, every session scaled to the page count of the book.
- The 7-day reading time is labelled "in the last 7 days".

## Not included
- Progress from kosync (`progress` table): the books screens use reading statistics only.
- F1 (ignore an accidental return to page 1), F2 (rewrite of existing data).

## Constraints
- Fork code is untrusted. Existing data is not rewritten.
- The migration makes going back to 0.3.1 require the add-on backup.

## Verification
- `npm run build`, `npm test --workspace=server`, with tests for two devices with different
  page counts, the status and the endpoint.
- The migration on a database created by the current release; the web UI in headless Edge with test
  data of two devices.
- Not verified here: anything on Home Assistant (needs a release and an add-on update).

## Definition of Done
- Small commits in the fork; index, `HANDOFF.md`, `ARCHITECTURE.md` updated; what was not run stated.
