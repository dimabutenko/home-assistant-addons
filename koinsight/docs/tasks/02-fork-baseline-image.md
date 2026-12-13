# 02 — Fork baseline image

## Goal
Our fork publishes an arm64 image of upstream `master` that starts and serves the app. Application code is unchanged.

## Scope
In the fork `dimabutenko/KoInsight` (clone `E:\src\KoInsight`):
- `Dockerfile`, runtime-image fix: `@koinsight/common` is imported at run time (`utils/ranges`) but the runtime stage lacks it. Copying `packages/common` is not enough (the sources are `.ts`): compile it to CommonJS in the builder and put the result in place of the workspace link.
- `Dockerfile`: install from the lockfile (`npm ci`), so a build is repeatable.
- `.github/workflows/release.yaml`: build `linux/arm64` on a native arm64 runner, start the container and probe it, then push `ghcr.io/dimabutenko/ha-addon-koinsight:<git tag>`. Trigger: tags that start with a digit (add-on versions have no `v`).
- Baseline tag: `0.3.0-baseline`.

## Constraints
- No changes under `apps/`, `packages/`, `plugins/`; no dependency or base image updates (task 05).
- The add-on manifest is not touched (task 06): the installed add-on stays on `v0.2.3`.
- Pushing needs the user's approval.

## Verification
- Local: the unfixed runtime layout fails on start; the fixed one starts and answers `/`, `/api/books`, `/api/stats`, `/api/devices`, `/api/plugin/download`.
- CI: the smoke step of the release workflow passes on the arm64 image, `ci.yaml` passes.
- The package is public: its manifest can be read without logging in.

## Definition of Done
- Fork changes committed and pushed, image published and publicly pullable; index and HANDOFF updated.
