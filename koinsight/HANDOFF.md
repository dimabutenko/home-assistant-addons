# koinsight handoff

## Status (2026-12-13)
Task 09 (F3) released as **0.4.0** (tag on fork `d7384c9`, workflow run 49128879894: arm64 build and smoke tests passed, image pushed). The add-on manifest says 0.4.0. Updated by the user and checked on Home Assistant (read-only, ingress API and log): 0.4.0 started, migration passed, no error lines (only 404 for books without a cover), progress in the list, on the book page and in the total matches the reading statistics. Not checked: the new controls clicked on the instance, a book read on two devices (there is none yet). Going back to 0.3.1 needs the backup taken before the update.
Task 10 (F25) released as **0.5.0** (tag on fork `0dab69a`, workflow run 49132570025 passed, image pushed). The add-on manifest says 0.5.0. Updated by the user and checked on Home Assistant (read-only, log and ingress API): 0.5.0 started, migration passed, no error lines (only 404 for books without a cover), the notes endpoint answers for every book and returns a stored note. Not checked: clicks in the UI on the instance, a plugin sync after the update. No Supervisor backup taken before 0.4.0 or 0.5.0 was found (the latest KoInsight one is from before 0.3.0).
Task 11 (F15) released as **0.6.0** (tag on fork `fbabd48`, workflow run 49135546543: build, smoke tests and push passed). The add-on manifest says 0.6.0. **Not checked:** the update on Home Assistant, a real phone. All chosen features (tasks 07-11) are implemented; no further task is planned.

Tasks 12 and 13 released as **0.6.1** (tag on fork `f848b1f`, workflow run 49137508274: build, smoke tests and push passed). The add-on manifest says 0.6.1. **Not checked:** the update on Home Assistant, a real phone. Upstream issues: `docs/upstream-issues.md`.

Tasks 14-17 (`49b9363`, `9c3469f`, `67ae1a0`, `c6c3c02`) are pushed to the fork, **not released**.
Tasks 18 and 19 (`4196485`, `0893838`) are pushed to the fork; 20 and 21 (`68e1997`, `9893a1e`) are **not pushed**. None of 18-21 is released. All chosen tasks are done. The add-on `CHANGELOG.md` has an "Unreleased" entry for 18-21 only: at release rename it to the version and add tasks 14-17. The plugin changed (task 21): the user has to reinstall it after the update.

## Verification (tasks 20 and 21, Windows, Node 26)
- `npm run build`, server tests from `E:\`: 287 passed, 1 skipped (4 new; `npm ci` not repeated, no dependency change); type check of `apps/web`: the same 14 older errors, server clean.
- Built server with test data, headless Edge at 390 px, 360 px dark and 1400 px: no highlights, another one, a long quote folded and unfolded, hide, reload, show again; no page errors, no horizontal overflow from the block.
- Plugin: the real `cover_sync.lua` with stubbed KOReader modules (`lupa`): custom cover set later, broken and replaced, entry left by the old plugin, suspend sync, two copies of a book.
- `DocSettings:findCustomCoverFile` read in KOReader `master`; the version on the user's reader was not checked.
- **Not run:** a reader, Docker build, a real phone, ingress, anything on Home Assistant.

## Verification (tasks 18 and 19, Windows, Node 26)
- `npm run build`, server tests: 283 passed, 1 skipped (19 new; `npm ci` not repeated, no dependency change); type check of `apps/web`: the same 14 older errors.
- Built server with test data, headless Edge at 390 px, 1400 px and 360 px dark (theme set in the app): forecast shown / not shown (finished, put aside); goal unset, partly done, exceeded, reload, turned off; no page errors, no horizontal overflow.
- Migration on a database with the 0.6.1 schema: applied, data kept. The previous server does not start on the new database ("migration directory is corrupt").
- **Not run:** Docker build, a real phone, ingress, anything on Home Assistant.

## Tasks 16 and 17
- 16: "Export to Markdown" on the book page, a download icon on the books page. Files of hidden books are only reachable from their own page.
- 17: two streak cards; a Time/Pages switch on the weekly and monthly charts. dannoh's code was read, not taken (server time zone there); the commit names the two commits whose streak rules it follows.

## Verification (tasks 16 and 17, Windows, Node 26)
- `npm run build`, server tests: 264 passed, 1 skipped (12 new; `npm ci` not repeated, no dependency change). `stats-service.test.ts` "works with reference pages" failed once (the known random collision), passed on the rerun.
- Type check of `apps/web`: 14 errors, 12 before; the 2 new ones are the two new cards hitting the old icon type error of `Statistic`.
- Built server with test data, headless Edge: both downloads at 390 px and 1400 px (Cyrillic file name); statistics page at 390 px, 1400 px and 360 px dark, no page errors, no horizontal overflow. The dark screenshot was not looked at.
- **Not run:** Docker build, a real phone, downloads through ingress or in the Home Assistant app (only the user can check the app), anything on Home Assistant.

## Tasks 14 and 15
- 14: `DELETE /syncs/progress/:id` on the web UI listener (404 on the published port); the list now returns `id`.
- 15: `PUT /api/books/:id/details`; empty authors or series are stored as `N/A`, as KOReader statistics do (`statistics.koplugin/main.lua`, KOReader `master`). Authors are edited one per line. No database or plugin change.

## Verification (tasks 14 and 15, Windows, Node 26)
- `npm run build`, server tests: 252 passed, 1 skipped (8 new; `npm ci` not repeated, no dependency change); type check of `apps/web`: the same count of older errors (12), server clean.
- Built server with test data, headless Edge at 390 px and 1400 px: delete (cancel, confirm), edit and reload; no page errors, no horizontal overflow.
- **Not run:** Docker build, a real phone, anything on Home Assistant, dark theme.
- Seen, not changed: the book page shows several authors on one line without a separator, and `N/A` for a missing series.

## Verification (task 13, Windows, Node 26)
- `npm run build`, server tests: 244 passed, 1 skipped (4 new); type check: same older errors.
- Built server, headless Edge: cover upload stores the file, the page stays. **Not run:** a download from the real Open Library, Home Assistant.

## Verification (task 12, Windows, Node 26)
- `npm run build`, server tests: 240 passed, 1 skipped; type check: same older errors.
- Built server with test data, headless Edge: bad annotation date shown as text, failed cover search shows a notice, no `NaN` in an empty week, no page errors.

## Verification (task 11, Windows, Node 26)
- `npm run build`, server tests: 240 passed, 1 skipped (`npm ci` not repeated, no dependency change).
- `tsc --noEmit` of `apps/web`: same older errors as before the change.
- Built server with test data, headless Edge at 390 px light, 360 px dark and 1400 px: all pages and book tabs, menu, day drawer, cover and upload dialogs; no horizontal overflow on a phone, no page errors.
- **Not run:** a real phone, the Home Assistant app, touch tooltips, Docker build.
- Older issues seen, not fixed: "Average pages per day" shows `NaN` for a week without reading; on desktop a very long unbroken title widens the books table.

## Task 10 (fork `master`)
- `9da5be9` BeInLife `a74d362`, author kept, AI trailer removed, no conflicts. `0dab69a` ours: see the spec.

## Verification (task 10, Windows, Node 26)
- `npm run build`, server tests: 240 passed, 1 skipped (`npm ci` not repeated, no dependency change).
- `tsc --noEmit` of `apps/web` has older errors (the build does not type check); none in the notes files.
- Built server on a database with the 0.4.0 schema: migration applied, book kept. Headless Edge:
  add (button and Ctrl+Enter), edit, delete with cancel and confirm, reload; no page errors.
- **Not run:** notes in the dark theme or on a narrow screen; Docker build; anything on Home Assistant.

## Task 09 (fork `master`)
- `9427c3e` `dda6cd0` `d3e2db7` `86dc46f`: mdavilag F3, cherry-picked with the author kept (their login and mobile layout code dropped in conflicts).
- `6f7f077` ours: position per device page count; calendar ranges scaled to the book; a finished book counts in full in "Total pages read". `d7384c9` badge not truncated.

## Verification (task 09, Windows, Node 26)
- `npm run build`, server tests: 233 passed, 1 skipped (`npm ci` not repeated, no dependency change).
- Built server on a database with the 0.3.1 schema and test data of two devices: migration applied, API values as expected.
- Headless Edge: books table, book page, status set to Read and back to Automatic, list filtered to Read; no page errors.
- **Not run:** calendar tooltip, cards view, statistics page in a browser; Docker build; anything on Home Assistant.

## Earlier releases
Tasks 07 and 08 released as **0.3.1** (tag on fork `a757a9d`, workflow run 49126080892). Add-on updated and plugin reinstalled by the user; checked on Home Assistant: version 0.3.1 running, 15 cover uploads answered 200, no error lines, 17 of 22 books have a cover. Why the other 5 have none was not checked on the reader. 
Known limit: a book once found without a cover is remembered on the reader (`settings/koinsight_no_cover.lua`), so a custom cover set for it later is not sent until that file is deleted. Fixed by task 21, not released yet.
Backup of `v0.2.3` on the instance: "KoInsight v0.2.3 before 0.3.0".

## Task 08 (fork `master`)
- `4dfd78c` server: `covers/wanted` and `covers/<md5>`; `a757a9d` plugin: `cover_sync.lua`, README.
- Smaller hand port of guerrerotook F13 (see the spec for what was left out). Plugin version unchanged.
- KOReader API (`BookInfo:getCoverImage`, `writeToFile`, `scaleBlitBuffer`) read in KOReader `master`; the version on the user's reader was not checked.

## Verification (task 08, Windows, Node 26)
- `npm ci` not repeated (no dependency change); `npm run build`, server tests: 210 passed, 1 skipped.
- Real plugin Lua (lupa, KOReader modules stubbed) against the built server with a password: full sync, second sync, suspend sync, wrong password behaved as specified.
- **Not run:** anything on a reader, covers in a browser, the new plugin against the old server, a Docker build.

## Task 07 (fork `master`)
- `73966a9` F6: hours are no longer rolled into days in `HH:MM` (dannoh `91d7527`, duration part, original author kept). mdavilag `ab46e2c` not needed: same fix.
- `4380c83` F32: request retry in the plugin (mdavilag `0030fad`, original author kept, AI trailer dropped). Not taken: its HTTPS switch. Added: retry on "temporary failure in name resolution" (LuaSocket `pierror.h`); per-book requests of a full sync are quiet; a failed statistics upload still shows the request error (password, network).
- `48cbfdf` ours: a whole number of days was shown as "N/A".

## Verification (task 07, Windows, Node 26)
- `npm ci`, `npm run build`, server tests: 204 passed, 1 skipped.
- Duration formatting: one-off vitest run of `dates.ts` (0 s to 100 h), not kept as a test: `apps/web` has no test script.
- Lua: all plugin files load with `lupa`; `call_api.lua` run with stubbed modules (retry count, no retry on timeout, popup only when not quiet).
- **Not run:** anything on a reader (`upload.lua` was only syntax-checked), the web UI in a browser.

## Verification (task 06, on Home Assistant)
- Started, migrations passed, no error lines in the log of the start.
- Books, devices and sync progress counts equal those before the update.
- Through ingress: API, plugin zip, `<base href>`; headless Edge renders `/`, `/stats`, `/syncs`. The only failed requests are 404 for books without a chosen cover.
- Host port: `/`, `/api/books`, `/syncs/progress` answer 404, the plugin download 200.
- Password set by the user: `POST /api/plugin/device` on the host port answers 401 without it.
- The user reinstalled the plugin on the reader and synced; the add-on log shows `POST /api/plugin/device` and `/api/plugin/import` answered 200, no error lines.
- **Not run:** upload of `statistics.sqlite` through ingress (the user will not do it); clicking through the UI from the Home Assistant frontend is not confirmed.

## Feature choice (user, 2026-12-13)
F6, F32, F13, F3, F25, F15 (tasks 07-11). The books have covers on the reader that KoInsight does not show.

## Verification (task 05, Windows, Node 26)
- `npm ci`, build and server tests pass (204 passed, 1 skipped). `stats-service.test.ts` "most pages in a day" fails now and then: random page numbers in the factory collide; not fixed.
- Production-only install outside the repository: upload, kosync, books, stats, genres, plugin zip; the database was created by the old dependencies and then read and written by the new ones.
- Headless Edge: `/`, `/books/1`, `/stats`, `/syncs` render. No clicking through the UI.
- Grype: installed production packages 2 medium (`minimatch` 10 inside `archiver`, patterns are not user input), the old set had 65; `alpine:3.25` 9 high (busybox, no fix published). Not a scan of the built image.
- In GitHub Actions: arm64 Docker build, smoke tests (start, SQLite write, no build tools, ingress port). Not run: a Grype scan of the built image, anything on Home Assistant.
- Task 04: upload through the path prefix not run. Task 03: the plugin was verified on a reader in task 06.

## Decisions (task 05)
- Node 26 LTS; runtime is plain Alpine with the node binary.
- New majors only for `better-sqlite3` 13 and `archiver` 8. React 19, Mantine 9, React Router 8, Recharts 3, Vite 8, Vitest 5, TypeScript 7, OpenAI 7 are left for later.

## Artifacts
- Fork `dimabutenko/KoInsight`, clone `E:\src\KoInsight` (remote `upstream`), `CLAUDE.md` with the commands.
- Here: `CLAUDE.md`, `ARCHITECTURE.md`, `docs/fork-features.md`, `docs/tasks/`.

## Facts not to re-check
- Upstream requires plugin version exactly `0.3.0`.
- Frozen image `v0.2.3` (Grype, arm64): 271 matches, 12 critical, 145 high; many are build tools/npm. Reachability not analysed. Grype is installed (winget `Anchore.Grype`).
- `grype dir:` on a `node_modules` folder reads no packages and reports nothing: scan a purl list or the image.
- Workflows are enabled on the fork.
- The fork's `tag-release.sh` still names the upstream image and adds `v` tags (which no longer trigger a release): do not use it.
- To run the built server locally, `@koinsight/common` must first be compiled to CommonJS as the `Dockerfile` does.
- `lupa` (pip) is installed for Lua checks.
- The installation maps container port 3000 to a non-default host port (read it from the add-on info).

## Blockers
None. Pushing either repository needs the user's approval.

## Chosen next (user, 2026-12-13)
From the upstream issues: tasks 14-21, all done. Not chosen: Home Assistant sensors. Everything else is declined. Release when the user asks.

## Next session prompt
No further task is planned. For the release, in a new chat:
```
KoInsight add-on, release of tasks 14-21. Read E:\src\home-assistant-addons\CLAUDE.md, and in E:\src\home-assistant-addons\koinsight: CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, CHANGELOG.md. The fork is E:\src\KoInsight. Back up the add-on before the update. Chat in Russian. Do not touch other add-ons.
```
