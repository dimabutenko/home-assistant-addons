# 83 — Reusable blocks: names in the debugger

**Goal:** both views of the debugger show which stages belong to which block (mockup 6).

## Scope
View A: a frame with the title over the stages of a place. View B: a group row in the stage tree. The places are taken
from the copy of the stages made at Record (`backend/debug.go` keeps the definitions' titles with it).

## Constraints
Stage positions, steps, the breakpoint and the recording stay as they are. Without blocks the page does not change.

## Verification
`go test`, `npm test`, `npm run build`, `docs/tasks/83-check/` with the patched Alloy; `66-check`, `67-check` and
`75-check` still pass. Read the output of each `check.mjs`: `run.sh` exits 0 on a failure.

## Definition of Done
- [ ] Code, tests and checks green.
- [ ] `00-index.md` and `HANDOFF.md` updated.
