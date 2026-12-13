# koinsight handoff

## Status (2026-12-13)
Task 06: released and installed, waiting for the user's checks. Image `ghcr.io/dimabutenko/ha-addon-koinsight:0.3.0` (workflow run 49118047063), add-on 0.3.0 on Home Assistant. Backup of `v0.2.3` on the instance: "KoInsight v0.2.3 before 0.3.0" (database, covers, options; contents listed before the update).

## Verification (task 06, on Home Assistant)
- Started, migrations passed, no error lines in the log of the start.
- Books, devices and sync progress counts equal those before the update.
- Through ingress: API, plugin zip, `<base href>`; headless Edge renders `/`, `/stats`, `/syncs`. The only failed requests are 404 for books without a chosen cover.
- Host port: `/`, `/api/books`, `/syncs/progress` answer 404, the plugin download 200.
- Password set by the user: `POST /api/plugin/device` on the host port answers 401 without it.
- **Not run:** upload of `statistics.sqlite` through ingress (the user will not do it); the plugin on the reader; clicking through the UI from the Home Assistant frontend.

## Remaining (user)
1. Sync from the reader, preferably with the plugin reinstalled from the add-on (it has a password field). The old plugin with `http://user:password@host:port` as the server URL is untested.

## Feature choice (user, 2026-12-13)
- Wanted: phone layout (F15), book notes (F25). The user sometimes reads on several devices (candidate F3). Covers are not needed (books have them).
- Proposed, waiting for confirmation: F6, F32, F3 (includes F4), F25, F15, in this order.

## Verification (task 05, Windows, Node 26)
- `npm ci`, build and server tests pass (204 passed, 1 skipped). `stats-service.test.ts` "most pages in a day" fails now and then: random page numbers in the factory collide; not fixed.
- Production-only install outside the repository: upload, kosync, books, stats, genres, plugin zip; the database was created by the old dependencies and then read and written by the new ones.
- Headless Edge: `/`, `/books/1`, `/stats`, `/syncs` render. No clicking through the UI.
- Grype: installed production packages 2 medium (`minimatch` 10 inside `archiver`, patterns are not user input), the old set had 65; `alpine:3.25` 9 high (busybox, no fix published). Not a scan of the built image.
- In GitHub Actions: arm64 Docker build, smoke tests (start, SQLite write, no build tools, ingress port). Not run: a Grype scan of the built image, anything on Home Assistant.
- Task 04: upload through the path prefix not run. Task 03: the plugin is **not verified on a reader**.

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

## Next session prompt
A new chat is cheaper.
```
KoInsight add-on, after task 06. Read E:\src\home-assistant-addons\CLAUDE.md, and in E:\src\home-assistant-addons\koinsight: CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, docs/tasks/00-index.md, docs/tasks/06-switch-image.md. Record the results of my checks (upload, password, reader) and close task 06; then help me choose features from docs/fork-features.md. Chat in Russian. Do not touch other add-ons.
```
