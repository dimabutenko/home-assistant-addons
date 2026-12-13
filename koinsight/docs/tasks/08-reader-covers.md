# 08 — The reader sends the cover from the book file

## Goal
Feature F13 of `docs/fork-features.md`: a book that has a cover on the reader gets the same cover in
KoInsight, without an external service.

## Scope
- Fork `dimabutenko/KoInsight` only: server (`/api/plugin`), KOReader plugin, tests, README note.
- Source: guerrerotook `2a75aef`, `e2aca0b` and the follow-ups up to `523be12`, read and ported by
  hand; a smaller version of the same idea.

## Design
- `POST /api/plugin/covers/wanted` `{version, md5s}` → `{wanted}`: the md5s of known books that have
  no stored cover.
- `POST /api/plugin/covers/<md5>?version=0.3.0`, body is the image. PNG, JPEG or GIF by content, at
  most 10 MB, md5 must be 32 hex characters and a known book.
- A stored cover (uploaded in the web UI or chosen from Open Library) is never overwritten.
- Plugin version stays `0.3.0`: the endpoints are additive. An old plugin keeps working, a new plugin
  on an old server skips covers.
- Plugin: the cover comes from KOReader's `BookInfo:getCoverImage` (includes a custom cover), scaled
  to at most 500 px, sent as PNG.
  - "Synchronize data": every book of the reading history that the server wants.
  - Sync on suspend: the open book only.
  - Only "this book has no cover" is remembered on the reader (own settings file). What was uploaded
    is not remembered, the server is asked each time.
  - A cover failure never stops the rest of the sync.
- Not taken: the version bump, the "Sync book covers" switch, "Re-upload book covers".

## Constraints
- Fork code is untrusted. Keep the plugin password support; the endpoints are behind it.

## Verification
- `npm ci`, `npm run build`, `npm test --workspace=server` with tests for the two endpoints.
- Lua: all plugin files load with `lupa`; the cover sync run with stubbed KOReader modules, against
  the built server.
- Behaviour on a reader is **not** verified here; it needs a release, an add-on update and a plugin
  reinstall.

## Definition of Done
- Small commits in the fork; index, `HANDOFF.md`, `ARCHITECTURE.md` updated; what was not run stated.
