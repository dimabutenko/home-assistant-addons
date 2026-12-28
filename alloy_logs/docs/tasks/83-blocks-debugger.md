# 83 — Reusable blocks: the debugger

**Goal:** both views of the debugger show which stages belong to which block (mockup 6), and a stage opens in the editor.

## Scope
- The recording keeps the titles and the map of the expansion made at Record.
- View A: a frame with the title over the stages of a place. View B: a group row in the stage tree.
- "Open in editor" goes to the place for a stage of a definition and to the stage itself otherwise.

## Constraints
Steps, positions and the breakpoint stay those of the expanded stages. Without blocks the page does not change.

## Verification
`go test`, `npm test`, `npm run build`, `docs/tasks/83-check/` with the patched Alloy; `66-check`, `67-check` and `75-check`
still pass. Read the output of each `check.mjs`: `run.sh` exits 0 on a failure.

## Definition of Done
- [x] Code, tests and checks green.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28, Windows)
- `npm test` (217 pass, 2 skipped: no `ALLOY_CONFIG_DIR`), `npm run build`, `go vet`, `go test`, `tests/test_addon.py` pass.
- `83-check` with the patched Alloy (patches 1-5) in headless Edge behind the CSP, light, dark and 390 px: the tree before
  and during a recording, the frames of view A, "Open in editor" for a stage of a definition, of a slot, after a place and
  inside a match. No violation, no overflow. `66-check`, `67-check`, `75-check` still pass. The only console line is the
  missing `favicon.ico` of the checks.
- Differs from mockup 6: a block does not collapse and has no summary of what it did.
- View A has no "Open in editor" for a stage, as before (only for a rule).
- The first stage of a place shows the comment of the place too: it is above it in the text Alloy runs.
- Not run: the image, HA, a copy of the files of HA. The user has not seen the page.
