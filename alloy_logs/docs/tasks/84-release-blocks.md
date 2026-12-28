# 84 — Release 0.35.0: reusable blocks

**Goal:** the add-on on HA has the blocks of tasks 77-83.

## Scope
`config.yaml` 0.35.0 (0.34.0 went to `origin/main` as the 5514/udp release, merged first), `CHANGELOG.md`, `DOCS.md`, `README.md` (also: going back to 0.34.0 needs detached places). Alloy and
its patch level do not change.

## Constraints
`.claude/rules/addon-manifest.md`. No push without the user's approval. Making blocks of the user's pipeline and changing its
general rules is done by the user on the page, not by this task.

## Verification
`addon-check`, `test_addon.py`, `go vet`, `go test`, `npm test`, `npm run build`, the checks of 79-83. After the update,
read-only on HA: started, components healthy, no errors in the log, the page answers with the CSP, `/api/pipeline` lists
the blocks the user made. Not run on the PC: the image build, arm64.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `origin/main` (0.34.0, 5514/udp) merged without conflicts.
- `tests/test_addon.py`, `go vet`, `go test`, `npm test` (216 pass, 2 skipped: no `ALLOY_CONFIG_DIR`), `npm run build` pass.
  `79-check` to `82-check` (stock Alloy) and `83-check` (patched, `+alloylogs.3`): no CSP violation, no overflow; in the
  console only the missing `favicon.ico`, and in 79 the expected 422 of the missing block. `addon-check`: consistent.
- Found by `80-check`: since task 81 the stage list threw a `TypeError` as soon as it had an added, unsaved stage, and
  **Save** could not be pressed. Fixed (`web/src/stages.ts`). The `run.sh` scripts exit 0 on such a failure.
- Not run: the image, arm64, HA. Pushed to `origin/main`. Open at that time: the update and the read-only checks on HA.

## Results on HA (2026-12-28, after the user's update; read-only)
- Add-on 0.35.0, `started`. `alloy_build_info`: `v1.23.0+alloylogs.3`, `arm64` (so the image was built and runs on arm64).
- `/-/ready` and `/-/healthy` OK, 11 of 11 components healthy.
- Log since the last start: no error; the only warnings are nginx "upstream response is buffered to a temporary file"
  (8, for `/pipeline/api/pipeline`; the same warning is in the log of earlier starts).
- `pipeline/` answers 200 with `default-src 'self'; style-src 'self' 'nonce-...'` (the header; the page was not opened in
  a browser, so no console check).
- `GET /api/pipeline`: `stale` false, `editable` true, 6 files without errors, `blocks` empty (the user has made none).
  So a block, its expansion and its debugger frames are not verified on HA.
