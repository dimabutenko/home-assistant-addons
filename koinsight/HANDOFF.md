# koinsight handoff

## Status (2026-12-13)
Task 01 done: `docs/fork-features.md` (features F1-F34 of other forks). Nothing built or run; no code or manifest changes. **Waiting for the user to choose features** (not part of the first version). Next: write the task 02 spec, then do it.

## Artifacts
- Fork `dimabutenko/KoInsight`, clone `E:\src\KoInsight` (remote `upstream` added). Nothing committed or pushed there.
- `CLAUDE.md`, `ARCHITECTURE.md`, `docs/fork-features.md`, `docs/tasks/00-index.md`, `docs/tasks/01-fork-feature-catalogue.md`.

## Facts not to re-check
- Upstream `master` image is expected to crash on start (`@koinsight/common` missing in the runtime stage); fix it in task 02. Not reproduced.
- Upstream requires plugin version exactly `0.3.0`.
- Frozen image `v0.2.3` (Grype, arm64): 271 matches, 12 critical, 145 high; many are build tools/npm. Reachability not analysed. Grype is installed (winget `Anchore.Grype`).
- Fork workflows: `release.yaml` hardcodes `ghcr.io/ko-insight/koinsight`; GitHub Actions must be enabled on a fork and a new GHCR package made public (user actions).
- The installed add-on is running; take a backup before switching its image.

## Blockers
None. Pushing either repository needs the user's approval.

## Next session prompt
A new chat is cheaper: task 02 does not need the fork diffs read for task 01.
```
Repository e:\src\home-assistant-addons, add-on koinsight. Read the root CLAUDE.md, koinsight/CLAUDE.md, koinsight/ARCHITECTURE.md, koinsight/HANDOFF.md and koinsight/docs/tasks/00-index.md. Write the spec koinsight/docs/tasks/02-fork-baseline-image.md (include the runtime-image fix noted in HANDOFF.md), then do task 02. Chat in Russian. Do not touch other add-ons.
```
