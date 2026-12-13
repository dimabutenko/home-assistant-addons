# koinsight handoff

## Status (2026-12-13)
Task 02 DONE: `ghcr.io/dimabutenko/ha-addon-koinsight:0.3.0-baseline` (fork commit `a30ac24`, arm64) is published and publicly readable. The add-on still uses `v0.2.3`. Next: task 03 (write its spec first). **Waiting for the user to choose features** of `docs/fork-features.md` (not part of the first version).

## Verification
- Release run 49103916147 passed: Docker build and start-up smoke test on an arm64 runner; the manifest is readable anonymously.
- Local, Node 22: without the fix the server fails with `Cannot find module '@koinsight/common/utils/ranges'`; tests 163 passed, 1 skipped.
- Not run: `ci.yaml` (master was pushed before workflows were enabled; it runs on the next push); the image on Home Assistant (task 06).

## Artifacts
- Fork `dimabutenko/KoInsight`, clone `E:\src\KoInsight` (remote `upstream` added): `Dockerfile`, `.github/workflows/release.yaml`.
- `CLAUDE.md`, `ARCHITECTURE.md`, `docs/fork-features.md`, `docs/tasks/`.
- The fork has no `CLAUDE.md`: add a short one (build/test commands, git rules, pointer to these specs; public repo, nothing about the installation) before the code tasks.

## Facts not to re-check
- Upstream requires plugin version exactly `0.3.0`.
- Frozen image `v0.2.3` (Grype, arm64): 271 matches, 12 critical, 145 high; many are build tools/npm. Reachability not analysed. Grype is installed (winget `Anchore.Grype`).
- Workflows are enabled on the fork.
- The fork's `tag-release.sh` still names the upstream image and adds `v` tags (which no longer trigger a release): do not use it.
- `better-sqlite3` 12.6.0 has no prebuild for the PC's Node 26; to run the server locally use `npx -y node@22`.
- The installed add-on is running; take a backup before switching its image.

## Blockers
None. Pushing either repository needs the user's approval.

## Next session prompt
A new chat is cheaper: task 03 is application code.
```
Task 03 of the KoInsight add-on. Read E:\src\home-assistant-addons\CLAUDE.md, and in E:\src\home-assistant-addons\koinsight: CLAUDE.md, ARCHITECTURE.md, HANDOFF.md, docs/tasks/00-index.md. Code lives in the fork E:\src\KoInsight: if it has no CLAUDE.md, add a short one first (see HANDOFF). Write the spec docs/tasks/03-koreader-password.md (password for the KOReader endpoints, CORS removed), then do task 03. Chat in Russian. Do not touch other add-ons.
```
