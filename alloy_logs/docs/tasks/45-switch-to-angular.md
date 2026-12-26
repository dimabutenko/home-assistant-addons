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
