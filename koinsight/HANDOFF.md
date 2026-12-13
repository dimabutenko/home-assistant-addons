# koinsight handoff

## Status (2026-12-13)
Task 06 IN_PROGRESS. Written, not committed and not released: manifest 0.3.0, translations, DOCS, README, CHANGELOG, spec. YAML parses, options match the schema, version matches the CHANGELOG. Nothing changed on Home Assistant.

Remaining, in order (needs the user's approval):
1. Tag `0.3.0` on the fork `master` (`caab3cd`), push the tag, check the workflow and that the image is publicly pullable.
2. Commit the files of this folder, push `main` of the add-on repository (stage only `koinsight/`: `twinkly_garland` has unrelated uncommitted work).
3. Home Assistant: partial backup of the add-on, reload the store, update, run the checks of the spec.

Record counts of the running `v0.2.3` were read before the update (books, devices, sync progress) and are kept out of the repository; if the chat is gone, read them again before updating. The installation maps container port 3000 to a non-default host port (from the add-on info).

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

## Notes for task 06
- Add `ingress`, `ingress_port: 8099`, `ingress_stream: true`, `INGRESS_PORT: "8099"`; remove `webui` and `map`. Without `INGRESS_PORT` the whole UI stays on port 3000.
- Add the `password` option (schema, translations, DOCS). The image already reads it from `/data/options.json`.
- Verify on Home Assistant: UI through ingress, upload of `statistics.sqlite`, port 3000 returns 404 for the UI.
- Reinstall the plugin on the reader to get the password field (an old plugin works with `http://user:password@host`, password without `@ : / ? #` or `%`).
- Existing sync accounts keep working; new ones must use the add-on password.

## Facts not to re-check
- Upstream requires plugin version exactly `0.3.0`.
- Frozen image `v0.2.3` (Grype, arm64): 271 matches, 12 critical, 145 high; many are build tools/npm. Reachability not analysed. Grype is installed (winget `Anchore.Grype`).
- `grype dir:` on a `node_modules` folder reads no packages and reports nothing: scan a purl list or the image.
- Workflows are enabled on the fork.
- The fork's `tag-release.sh` still names the upstream image and adds `v` tags (which no longer trigger a release): do not use it.
- To run the built server locally, `@koinsight/common` must first be compiled to CommonJS as the `Dockerfile` does.
- `lupa` (pip) is installed for Lua checks.
- The installed add-on is running; take a backup before switching its image.

## Blockers
None. Pushing either repository needs the user's approval.

## Next session prompt
A new chat is cheaper: this one is full of package and scan output.
```
Task 06 of the KoInsight add-on. Read E:\src\home-assistant-addons\CLAUDE.md, E:\src\KoInsight\CLAUDE.md, and in E:\src\home-assistant-addons\koinsight: CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, docs/tasks/00-index.md. Write the spec docs/tasks/06-switch-image.md (switch the add-on to our image, ingress, password option, docs, release, verify on Home Assistant with a backup) and do it. Chat in Russian. Do not touch other add-ons.
```
