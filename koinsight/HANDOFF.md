# koinsight handoff

## Status (2026-12-13)
Research and decisions done, fork created, plan written. No code or manifest changes yet. Next: task 01.

## Artifacts
- Fork `dimabutenko/KoInsight`, clone `E:\src\KoInsight` (remote `upstream` added). Nothing committed or pushed there.
- `CLAUDE.md`, `ARCHITECTURE.md`, `docs/tasks/00-index.md`, `docs/tasks/01-fork-feature-catalogue.md`.

## Facts not to re-check
- Frozen image `v0.2.3` (Grype, arm64): 271 matches, 12 critical, 145 high; many are build tools/npm. Reachability not analysed. Grype is installed (winget `Anchore.Grype`).
- Fork workflows: `release.yaml` hardcodes `ghcr.io/ko-insight/koinsight`; GitHub Actions must be enabled on a fork and a new GHCR package made public (user actions).
- The installed add-on is running; take a backup before switching its image.

## Blockers
None. Pushing either repository needs the user's approval.

## Next session prompt
```
Repository e:\src\home-assistant-addons, add-on koinsight. Read the root CLAUDE.md, koinsight/CLAUDE.md, koinsight/ARCHITECTURE.md, koinsight/HANDOFF.md and koinsight/docs/tasks/01-fork-feature-catalogue.md, then do task 01. Chat in Russian. Do not touch other add-ons.
```
