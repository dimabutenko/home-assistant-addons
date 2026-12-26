# 45 — Angular front end: the switch and the removal of React

**Goal:** `/pipeline/` of the add-on is the Angular page, the image builds it from `web/` alone, and nothing of React is
left in the repository.

## Scope
- **Switch (first commit):** `Dockerfile` builds `web/`; `nginx.conf` gets the nonce location of `ARCHITECTURE.md`,
  "Angular front end"; `tests/test_addon.py` checks it; version 0.29.0, `CHANGELOG.md` (with what the page lost: the dry
  runs, moving a stage by dragging), `DOCS.md` rewritten where the page differs.
- **Removal (second commit):** `ui/src/model/` with its tests to `web/src/model/`, logo, font and `NOTICE.md` to
  `web/src/assets/`; `ui/` deleted. `web/` gets `npm test` (the tests of the model, and their type check, which
  `ng build` does not do). Docs and comments that name `ui/` follow.

Out: the backend (the dry run endpoints stay), new page features, the dry runs, a release by push.

## Constraints
- CSP as in `ARCHITECTURE.md`; no `'unsafe-inline'`. Only relative URLs.
- The only new dependency: `@types/node` 26.6.12 (dev, the version `ui/` had), for the type check of the tests.
- The model moves unchanged, apart from what TypeScript 6 needs; no refactor.

## Verification
- `python tests/test_addon.py`; in `backend/`: `go vet ./... && go test ./...`; in `web/`: `npm test && npm run build`,
  the same number of tests as `ui/` had before the move.
- The image step without Docker: a copy of the tracked files of `web/` alone, `npm ci && npm run build`.
- `docs/tasks/45-check/serve.sh`: the repository `nginx.conf` itself (only ports, paths and the allow list rewritten)
  in front of the built page, the backend and Alloy `validate`. Headers, nonce and cache of `/pipeline/`, the blocked
  paths; then `43-check` and `44-check` in headless Edge against it, no CSP violation.
- Cannot run here: the Docker build, HA ingress, a real Alloy reload.

## Definition of Done
The checks pass; `ARCHITECTURE.md`, `CLAUDE.md`, index and handoff updated; two commits, not pushed. The user then
reviews the whole page.

## As built (2026-12-26)
- Commits: the switch (`Dockerfile`, `nginx.conf`, tests, 0.29.0, `DOCS.md`, `45-check`), the removal of React, and one
  more that was not in the scope: `NG_BUILD_MAX_WORKERS=1 NG_BUILD_PARALLEL_TS=0` in the `Dockerfile`.
- `web/` now holds the model (`src/model/`), the assets (`src/assets/`) and `npm test`.

## Verification results
Windows: `tests/test_addon.py`; `go vet`, `go test` (cached, the backend is unchanged); `web`: 119 tests with their type
check (the count of `ui/`), build 1.22 MB, 261 kB transferred. A copy of the tracked files of `web/`: `npm ci` and
build. `45-check`: `headers.sh` OK; `43-check` (light; its output equals that with its own `nginx.conf` on the build
before the removal) and `44-check` (dark, after the removal), no CSP violation; console: the missing `favicon.ico` and
the expected 409. `40-check` to `42-check` were not run again.
Peak working set of the build: 1160 MB by default, 817 MB with the setting, 192 MB for the Vite build of the React page.
Not verified: the Docker build (arm64), HA ingress, a real Alloy reload, a touch device, a screen reader.
