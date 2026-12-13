# Features in other KoInsight forks

Compared on 2026-12-13 with `Ko-Insight/KoInsight:master` (`dda2240`). All branches of the 20 third-party forks pushed after 2026-08-01, plus our own fork. Nothing was built or run and no code was copied. Fork content is untrusted.

**How to read the tables**

- **Size:** files and added/removed lines summed over the listed commits (lock files and Markdown excluded). A rough measure of porting work.
- **DB:** adds a database migration. **Plugin:** changes the KOReader plugin, so the plugin on the reader has to be reinstalled.
- **Seen:** `code` = the relevant diff was read; `part` = some of it; `msg` = **code unread**, only commit message, file list or README.

## Before task 02: the baseline image probably crashes

`apps/server/src/books/books-service.ts` at `dda2240` imports `@koinsight/common/utils/ranges` at run time, while the runtime stage of the upstream `Dockerfile` does not copy `packages/common`. `v0.2.3` does not have this import. Confirmed by reading upstream code; several forks fix a crash here (BeInLife `c04cb72`, stantonb `9266f56`, birosrichard `2d667b0`, guerrerotook `3c48e06` `91585da` `23e31e4`, valen `7e6e2af`). **Not reproduced by us.** The fix is a few lines and belongs in task 02, not in the feature choice.

## 1. Reading data correctness

| # | What the user gets | Source and commits | Size | DB | Plugin | Seen | Risk and overlap |
|---|---|---|---|---|---|---|---|
| F1 | An accidental return to page 1 no longer resets a book's progress | hattivatt `4e9f28f` | part of F2 | no | no | code | Small rule, but written on top of F2; needs a hand port |
| F2 | Correct progress for a book read on two devices with different page counts; progress = last page read, not the furthest one; manual upload asks which device | hattivatt `8ec50a6` `9a61e0c` (+F1) | 33 files +2398/-284 | no | no | part | Large. Includes a one-off script that rewrites existing data. Overlaps F3 |
| F3 | Books list and book page show the same progress; "reading"/"read" status with manual override; consistent "pages read" and calendar page ranges | mdavilag `966bba9` `de17e4a` `0920872` `ba744b9` | 24 files +571/-90 | yes | no | part | Changes what the statistics count. Overlaps F2, F4, F5 |
| F4 | Books list shows the same progress as the book page (smallest form of the above) | stantonb `68d30d2` | 2 files +7/-5 | no | no | msg | Very low. Overlaps F3 |
| F5 | "Finished / unfinished" filter on the books list | birosrichard `3d1d79d` (part) | part of F17 | no | no | code | It compares the cumulative page-turn counter with the page count, so re-reading can mark a book finished. F3 is better |
| F6 | Reading time over 24 h is shown correctly | dannoh `91d7527` (also sort by pages); mdavilag `ab46e2c` | 2 files +13/-4 | no | no | msg | Very low. Real bug fix |
| F7 | Accidental one-page sessions are ignored in statistics | jeffhammett `2700150` | 7 files +163/-12 | no | no | code | Filters at read time, data stays. Also drops real one-page sessions. Written together with F30 |
| F8 | Delete a wrong reading session on the book page | jeffhammett `5822ece` | 13 files +309/-6 | yes | no | part | Hides rows through a block list, data stays. Mixed with F30 code |
| F9 | Merge two entries of the same book | jeffhammett `2e67e0e`; nachomartinez30 `7e18a92` (part) | 5 files +225 | no / yes | no | part | **Changes reading data, no undo.** jeffhammett's version does not stop the reader from recreating the old entry on the next sync; nachomartinez30 adds an MD5 alias table for that, but inside a 97-file commit |

## 2. Covers

| # | What the user gets | Source and commits | Size | DB | Plugin | Seen | Risk and overlap |
|---|---|---|---|---|---|---|---|
| F10 | Missing covers fetched from Open Library after each sync | mdavilag `6c31f17` `ee6032e` | 11 files +416/-17 | yes | no | code | Sends titles and authors to Open Library. Matches by free text, so wrong covers are possible |
| F11 | Same, fetched when the cover is first shown | stantonb `251e0f3` | 6 files +188/-11 | no | no | msg | Simplest variant |
| F12 | Same, only on exact title + author match; searches LitRes first (good for Russian books), then Open Library, optionally Google Books | BeInLife `2c1ef44` `c6cdb52` | 8 files +598/-26 | no | no | part | Sends titles and authors to these services. Fewest wrong covers by design |
| F13 | The reader sends the cover taken from the book file itself | guerrerotook `2a75aef` `e2aca0b` `b4a3f00` `40280b4` `d62a5fb` `523be12` | 9+ files, about +900 | no | yes | part | No external service; covers match Calibre's. Raises the required plugin version to 0.4.0. New upload endpoint needs the task 03 password |
| F14 | Set a cover by pasting an image URL | birosrichard `3d1d79d` (part) | part of F17 | no | no | part | Server fetches a user-given URL; has a private-address block list, not reviewed |

F10-F13 are alternatives; F13 combines well with one of the others.

## 3. Interface

| # | What the user gets | Source and commits | Size | DB | Plugin | Seen | Risk and overlap |
|---|---|---|---|---|---|---|---|
| F15 | Usable on a phone: lists, book page, calendar; theme toggle | mdavilag `4b73baa` `ab46e2c` | 35 files +705/-296 | no | no | msg | Relevant for the HA mobile app. Built on top of their login work; conflicts with other UI changes |
| F16 | Upload covers up to the configured size (phone photos), readable error messages | mdavilag `6ded40d` | 5 files +46/-5 | no | yes | msg | Low |
| F17 | Reworked calendar and books table | birosrichard `3d1d79d` | 22 files +971/-309 | no | yes | part | One commit mixes calendar, F5, F14 and plugin error messages |
| F18 | Daily reading streaks, richer statistic cards | dannoh `b885215` `81fd213` `3effcc2` | 10 files +287/-20 | no | no | part | Low. Day boundaries follow the server time zone. Overlaps F21 |
| F19 | Faster statistics page and calendar (split API, date ranges) | dannoh master, 2026-07-30 commits (`4c650f3` ... `57f99d6`) | 19 files +1295/-602 | no | no | msg | Worth it only if the pages are slow now |
| F20 | Pages-read tooltip in calendars | already in upstream `master` (#124) | - | - | - | msg | We get it with the baseline; nothing to do |
| F21 | New home dashboard: current book, estimated finish date, streak, history | Valen1611 `9f52c90` `9376a76` `ab10249` | 15 files +1306/-115 | no | no | msg | Depends on F23 |
| F22 | "Aurora glass" theme, sidebar, Kindle-style calendar | Valen1611 `87a1e83` `5526dfb` `9315eb6` `afdd64c` `d845282` | about +1200 | no | no | msg | Taste; heavy conflicts with any other UI change |

## 4. New features

| # | What the user gets | Source and commits | Size | DB | Plugin | Seen | Risk and overlap |
|---|---|---|---|---|---|---|---|
| F23 | Reading lists / wishlist, matched with books on the reader | Valen1611 `7e6e2af` | 27 files +1601/-12 | yes | no | msg | Uses Open Library search |
| F24 | Authors page with photos and an author cloud | Valen1611 `e4bc7a4` `c155c91` | 29 files +1892/-33 | yes | no | msg | Downloads photos from Open Library |
| F25 | Free-form notes about a book, written in the web UI | BeInLife `a74d362` | 12 files +452 | yes | no | msg | Self-contained; own table that sync never touches |
| F26 | Vocabulary: words looked up on the reader, with context; "finished" list; home page | nachomartinez30 `7e18a92` `f21cadf` | 97 files +4439/-302 | yes (3) | yes | msg | Unfocused commit with tool caches and personal scripts; porting is expensive |
| F27 | Dictionary definitions for those words (Wiktionary) | nachomartinez30 `bdb02f1` | 33 files +2391/-288 | yes | yes | msg | Needs F26; sends looked-up words to Wiktionary |
| F28 | Readest (app) reading statistics accepted | stantonb `bf9d073` `bb4c10c` | 6 files +486/-7 | no | no | msg | Only if Readest is used. New endpoints on the published port; second commit deletes duplicate events |
| F29 | Slovak translation of the plugin | misko903 `95c6efc` | 5 files +84/-15 | no | yes | msg | Adds a translation mechanism usable for Russian |
| F30 | Audiobookshelf listening statistics; also WebDAV pull of `statistics.sqlite`, series, settings page | jeffhammett master (from `b06e945`) | 94 files +7971/-1945 | yes (10) | no | msg | Effectively another product, forked before the last 11 upstream commits. Stores third-party passwords and API keys |
| F31 | JSON description of the HTTP API (`/api/schema`) | hattivatt `cbb88cb` | 8 files +688 | no | no | msg | Useful only for scripts and agents |

## 5. Plugin behaviour

| # | What the user gets | Source and commits | Size | DB | Plugin | Seen | Risk and overlap |
|---|---|---|---|---|---|---|---|
| F32 | Sync no longer fails while Wi-Fi is still connecting | mdavilag `0030fad` | 2 files +80/-17 | no | yes | msg | Low |
| F33 | Sync on exit, throttled quiet sync on suspend | hattivatt `1702e99` (part) | part of 4 files +308/-48 | no | yes | msg | Mixed with plugin authentication |
| F34 | Plugin updates itself from GitHub releases | guerrerotook `feba648` `6086067` `c9311e0` `2d74b86` | 9 files +1173/-108 | no | yes | msg | **Downloads and installs code on the reader.** Would have to point at our fork and needs a full review first |

## 6. Authentication (input for task 03, not part of the choice)

| Source and commits | Approach | Seen |
|---|---|---|
| BeInLife `54def41` | Basic Auth for web and API, kosync keeps its own auth, switch to disable registration, plugin turns `user:pass@host` into a header | part |
| stantonb `faf4433` | Basic Auth from two env variables; says the unchanged plugin works with `user:pass@host` | msg |
| riginding `ade7674` | Plugin settings with user and password; nginx example listing which routes must stay open | part |
| hattivatt `1702e99` | Plugin settings with user and password, password redacted from logs | msg |
| mdavilag `9c2cbcd` | Login page; plugin endpoints left open, insecure default password and secret | msg |
| Evan-2007 `75c67c1` | OIDC and per-user data, 45 files, database change | part |

- stantonb and BeInLife **disagree** on whether the plugin needs a change for `user:pass@host`. Upstream `call_api.lua` passes the URL to `socket.http` as it is. Test on a real reader in task 03.
- riginding's nginx file is a handy route list: open `/users/create`, `/users/auth`, `PUT /syncs/progress`, `GET /syncs/progress/<document>`; the rest protected.
- Upstream requires the plugin version to equal `0.3.0` exactly; mdavilag `ab8294f` removes this check. Keep in mind when our plugin changes.

## Nothing to take

- majorge, Heatlass, seanclancy, pkhanpara, hukitan: no commits of their own.
- binarymelon: its changes are early versions of work that is upstream or superseded.
- Martreides: server URL validation in the plugin; upstream has its own (#128).
- guerrerotook `9837e65`: ports of upstream PRs #120, #110, #109 (calendar, cover selector, docs); **unread**, could be checked if F17 or covers are chosen.
- `gg/*` branches (in stantonb and in our fork): upstream maintainer's unmerged developer work (build typing fix, seed data).

## Suggestion

- Low cost, clear value: F4, F6, F32, then F1 (with a hand port) and F13 or F12.
- Worth considering: F3, F15, F18, F25.
- Avoid unless specifically wanted: F26-F27, F30, F34, and any of the login variants (ingress replaces them).
