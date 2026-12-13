# KoInsight add-on: architecture

## Decisions (user, 2026-12-13)
- Own fork of KoInsight on GitHub; add-on name and slug stay `KoInsight` / `koinsight`.
- First version: password and CORS fix, dependency update, ingress.
- Features from other forks: catalogue first, the user picks afterwards. Not part of the first version.
- BookOrbit was rejected for now: it replaces the user's Calibre-Web Automated, has no ingress, needs PostgreSQL.

## Features chosen from other forks (user, 2026-12-13)
F6, F32, F13, F3 (includes F4), F25, F15, in this order (`docs/fork-features.md`, tasks 07-11). The books on the reader have covers that KoInsight does not show, hence F13.

## Baseline
- Upstream `master` at `dda2240`: 8 commits after `v0.2.3`, no new database migrations.
- `master` imports `@koinsight/common/utils/ranges` at run time, but the runtime stage of its `Dockerfile` does not copy `packages/common`: the server crashes on start (reproduced outside Docker). Copying the package is not enough, its sources are `.ts`: the fork's `Dockerfile` compiles it to CommonJS in place of the workspace link.
- Node 22 upstream (26 in the fork), Express, Knex + SQLite, React + Vite (turbo monorepo); KOReader plugin in `plugins/koinsight.koplugin` (Lua).
- Upstream problems: no authentication on the web UI and API (including delete and upload), CORS `*`, frontend paths bound to `/`, frozen dependencies and base image.

## Design (add-on 0.3.0, task 06)
- **Image:** built by GitHub Actions in the fork, `ghcr.io/dimabutenko/ha-addon-koinsight`, `linux/arm64`. Add-on version from `0.3.0` without a `v` prefix. The workflow (`release.yaml` of the fork) runs on tags that start with a digit and pushes only after a start-up smoke test; run by hand it builds and tests without publishing.
- **Runtime** (task 05): Node 26 binary on plain `alpine:3.25`, production dependencies of the server only; no package managers or compiler. `better-sqlite3` 13 (N-API, bundled binary), whose build script `allowScripts` denies.
- **Two listeners** (when `INGRESS_PORT` is set, which the manifest does; without it one listener serves everything, for development and plain Docker):
  - ingress port: full web UI and API, accepts only the Supervisor (`172.30.32.2`); Home Assistant login is the authentication;
  - port 3000 (published): only what KOReader needs (kosync routes, `/api/plugin`), protected as described under **Password**.
- This removes the web UI from the published port and needs no login page.
- **Password** (task 03): `KOINSIGHT_PASSWORD`, else `password` in `/data/options.json`; empty leaves the endpoints open with a warning. `/api/plugin/*` uses HTTP Basic (any user; the plugin has a password field), except the public plugin download. A kosync account can be created only with the add-on password as its password (stock KOReader sends its MD5); sign-in and progress keep kosync's own authentication.
- **Path prefix:** Vite relative `base`; the server writes `X-Ingress-Path` into `<base href>` of `index.html`; router `basename` and API URL come from it.
- **Manifest for ingress:** `ingress: true`, `ingress_port: 8099`, `INGRESS_PORT: "8099"` in `environment`, `ingress_stream: true`. Without streaming the Supervisor reads the body into memory with a 16 MiB limit (`supervisor/api/__init__.py`), too little for an uploaded `statistics.sqlite`.
- **CORS:** removed (the UI is same-origin).
- **No `map` key:** Supervisor always mounts `/data`.

## Covers from the reader (task 08)
- The plugin asks `POST /api/plugin/covers/wanted` which of its md5s need a cover, then sends each to `POST /api/plugin/covers/<md5>` (image body, version in the query, same password).
- The server never overwrites a stored cover, so a cover chosen in the web UI stays.
- Plugin version stays `0.3.0`: the endpoints are additive, old plugin and old server keep working.
- The reader remembers books without a cover (`settings/koinsight_no_cover.lua`) together with the
  custom cover seen then; setting or replacing one makes the book be tried again (task 21).

## Reading progress and status (task 09)
- Progress is the position of the latest reading session of any device: `page / total_pages` of that session, scaled to the page count of the book (reference pages, else the largest device). Page numbers of different devices are never compared directly.
- Status `reading`/`read` is derived on each request (`read`: some session reached the last page, one page of slack); only the manual override is stored (`book.status_override`).
- kosync progress is not used by the books screens.
- The migration `20260818120000_add_status_override_to_book` means a return to 0.3.1 needs the add-on backup.

## Book notes (task 10)
- Table `book_note`, keyed by `book_md5`, separate from the synced `annotation` table: KOReader sync
  does not write it. Deleting a book deletes its notes; hiding keeps them.
- `/api/books/:id/notes`, ingress listener only, like the rest of the web API.
- The migration `20260924000000_create_book_note_table` means a return to 0.4.0 needs the add-on backup.

## Phone layout (task 11)
- One breakpoint, Mantine `md` (62em): `useIsMobile` in code, `$mantine-breakpoint-md` in CSS. Desktop layout is not changed.
- On a phone a calendar day is a dot and its details open in a bottom drawer.
- Ported by hand from mdavilag, without their login work and swipe gesture.

## Markdown export (task 16)
- `GET /api/books/export` (all visible books that have notes or highlights) and
  `/api/books/:id/export`, ingress listener only. Bookmarks and deleted annotations are left out.

## Statistics by day (task 17)
- Streaks, pages per day and pages per month are computed in the browser from the page stats already
  sent: the browser's time zone decides the day, as in the calendar. The older server figures
  (longest day, most pages in a day, monthly reading time) still use the server's time zone.
- The rules are in `packages/common/utils/reading-stats.ts`, tested from the server.

## Finish forecast (task 18)
- Computed in the browser (`finishForecast` in `reading-stats.ts`): gain of position over the last
  14 days; the thresholds are in the spec.

## Daily goal (task 19)
- One row in `reading_goal` (none: off). `GET /api/goal?since=<ms>` returns the goal and the reading
  time of visible books since then; the browser sends the start of its day. `PUT /api/goal`.
  Ingress listener only.
- The migration `20261213000000_create_reading_goal_table` means a return to 0.6.1 needs the add-on backup.

## Random highlight (task 20)
- `GET /api/highlights/random?except=<id>`, ingress listener only: a highlight or note with text of a
  visible book. Whether the block is shown is kept in the browser.

## Password is optional (user, 2026-12-13)
Schema `password?`, default empty: the KOReader endpoints stay open and the server logs a warning.
