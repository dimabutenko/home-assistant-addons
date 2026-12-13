# koinsight handoff

## Status (2026-12-13)
Task 04 DONE: two listeners and path prefix are pushed to the fork (`3232e26`). Tasks 03 and 04 are **not released**; the add-on still uses `v0.2.3`. Next: task 05 (write its spec first). **Waiting for the user to choose features** of `docs/fork-features.md` (not part of the first version).

## Verification (task 04)
- Local, Node 22: build passes; tests 204 passed, 1 skipped (run from `E:\...`; from a lower-case `e:\...` path two test files report "No test suite found").
- `ci.yaml` passed on `3232e26` (run 49106101190).
- Built server behind a local proxy that adds a prefix, headless Edge: `/`, `/books/1`, `/syncs` render, assets and API load from under the prefix, nothing is requested outside it.
- Not run: clicking through the UI, upload through the prefix, Docker build, the new ingress smoke test in `release.yaml`, anything on Home Assistant.
- Task 03: the plugin is **not verified on a reader**.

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
- Workflows are enabled on the fork.
- The fork's `tag-release.sh` still names the upstream image and adds `v` tags (which no longer trigger a release): do not use it.
- To run the built server locally, `@koinsight/common` must first be compiled to CommonJS as the `Dockerfile` does.
- `apps/server/package-lock.json` in the fork is a stale upstream leftover (the root lockfile is the one used); task 05.
- `lupa` (pip) is installed for Lua checks.
- The installed add-on is running; take a backup before switching its image.

## Blockers
None. Pushing either repository needs the user's approval.

## Next session prompt
A new chat is cheaper: task 05 (dependencies, base image) does not reuse the ingress code.
```
Task 05 of the KoInsight add-on. Read E:\src\home-assistant-addons\CLAUDE.md, E:\src\KoInsight\CLAUDE.md, and in E:\src\home-assistant-addons\koinsight: CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, docs/tasks/00-index.md. Write the spec docs/tasks/05-dependencies.md (dependency and base image update, runtime image without build tools), then do task 05. Chat in Russian. Do not touch other add-ons.
```
