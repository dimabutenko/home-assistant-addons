# koinsight handoff

## Status (2026-12-13)
Task 03 DONE: password for the KOReader endpoints and CORS removal are pushed to the fork, **not released**. The add-on still uses `v0.2.3`. Next: task 04 (write its spec first). **Waiting for the user to choose features** of `docs/fork-features.md` (not part of the first version).

## Verification (task 03)
- Local, Node 22: server build passes; tests 177 passed, 1 skipped (run from `E:\...`; from a lower-case `e:\...` path two test files report "No test suite found"). One `stats-service` test failed once before the change on colliding random factory data.
- Built server over HTTP: 401 without the password, 200 with it (header or URL credentials), registration 402/201, no CORS header.
- Plugin: LuaJIT syntax check and the header function with stubbed KOReader modules. **Not verified on a reader**, including the password field of the settings dialog.
- `ci.yaml` passed on `8892ef6` (run 49105424404).
- Not run: Docker build, anything on Home Assistant.

## Artifacts
- Fork `dimabutenko/KoInsight`, clone `E:\src\KoInsight` (remote `upstream`), `CLAUDE.md` with the commands.
- Here: `CLAUDE.md`, `ARCHITECTURE.md`, `docs/fork-features.md`, `docs/tasks/`.

## Notes for task 06
- Add the `password` option (schema, translations, DOCS). The image already reads it from `/data/options.json`.
- Reinstall the plugin on the reader to get the password field (an old plugin works with `http://user:password@host`, password without `@ : / ? #` or `%`).
- Existing sync accounts keep working; new ones must use the add-on password.

## Facts not to re-check
- Upstream requires plugin version exactly `0.3.0`.
- Frozen image `v0.2.3` (Grype, arm64): 271 matches, 12 critical, 145 high; many are build tools/npm. Reachability not analysed. Grype is installed (winget `Anchore.Grype`).
- Workflows are enabled on the fork.
- The fork's `tag-release.sh` still names the upstream image and adds `v` tags (which no longer trigger a release): do not use it.
- To run the built server locally, `@koinsight/common` must first be compiled to CommonJS as the `Dockerfile` does.
- `apps/server/package-lock.json` in the fork is a stale upstream leftover (the root lockfile is the one used); task 05.
- `lupa` (pip) is installed for Lua checks.
- The installed add-on is running; take a backup before switching its image.

## Blockers
None. Pushing either repository needs the user's approval.

## Next session prompt
A new chat is cheaper: task 04 is a different part of the code (web app and listeners).
```
Task 04 of the KoInsight add-on. Read E:\src\home-assistant-addons\CLAUDE.md, E:\src\KoInsight\CLAUDE.md, and in E:\src\home-assistant-addons\koinsight: CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, docs/tasks/00-index.md. Write the spec docs/tasks/04-ingress.md (two listeners, path prefix), then do task 04. Chat in Russian. Do not touch other add-ons.
```
