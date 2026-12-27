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
- [ ] Code, tests and checks green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
