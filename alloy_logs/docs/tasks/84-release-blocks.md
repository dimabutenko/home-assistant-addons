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
- Not run: the image, arm64, HA. Open: the push (not approved yet), the update and the read-only checks on HA.
