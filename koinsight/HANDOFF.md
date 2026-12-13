# koinsight handoff

## Status (2026-12-13)
Task 02 IN_PROGRESS: fork commit `a30ac24` and tag `0.3.0-baseline` are pushed, but **no workflow run started**: the user has to enable workflows on the fork's Actions tab. Task 01 done (`docs/fork-features.md`); **waiting for the user to choose features** (not part of the first version).

## Verification so far
- Ran, outside Docker (Node 22 on Windows, the runtime-stage layout recreated by hand): without the fix the server fails with `Cannot find module '@koinsight/common/utils/ranges'`; with it `/`, `/api/books`, `/api/stats`, `/api/devices`, `/api/plugin/download` answer 200.
- Not run: the Docker build and the release workflow (no Docker on this PC).

## Remaining for task 02
1. User action: enable workflows on the fork's Actions tab. Then, with approval, delete the remote tag `0.3.0-baseline` and push it again (an earlier push does not trigger a run). `ci.yaml` runs from the next push to `master`.
2. Watch `ci.yaml` and `release.yaml` (`gh run watch`).
3. User action: make the GHCR package `ha-addon-koinsight` public; then check that its manifest is readable without logging in.

## Artifacts
- Fork `dimabutenko/KoInsight`, clone `E:\src\KoInsight` (remote `upstream` added): `Dockerfile` and `.github/workflows/release.yaml` changed.
- `CLAUDE.md`, `ARCHITECTURE.md`, `docs/fork-features.md`, `docs/tasks/00-index.md`, `01-fork-feature-catalogue.md`, `02-fork-baseline-image.md`.

## Facts not to re-check
- Upstream requires plugin version exactly `0.3.0`.
- Frozen image `v0.2.3` (Grype, arm64): 271 matches, 12 critical, 145 high; many are build tools/npm. Reachability not analysed. Grype is installed (winget `Anchore.Grype`).
- GitHub Actions is enabled on the fork.
- The fork's `tag-release.sh` still names the upstream image and adds `v` tags (which no longer trigger a release): do not use it.
- `better-sqlite3` 12.6.0 has no prebuild for the PC's Node 26; to run the server locally use `npx -y node@22`.
- The installed add-on is running; take a backup before switching its image.

## Blockers
Pushing either repository needs the user's approval.

## Next session prompt
```
Repository e:\src\home-assistant-addons, add-on koinsight. Read the root CLAUDE.md, koinsight/CLAUDE.md, koinsight/ARCHITECTURE.md, koinsight/HANDOFF.md and koinsight/docs/tasks/02-fork-baseline-image.md, then finish task 02. Chat in Russian. Do not touch other add-ons.
```
