# 85 — Reusable blocks of the user's pipeline: prepare on a copy

**Goal:** the user has a proposal to accept or change: blocks for the duplicated stages of their pipeline, tried on a local
copy, with the proof that the expanded pipeline processes lines as the running one does. Asked for by the user
(2026-12-28); it replaces "the user makes the blocks on the page" of task 84.

## Scope
- Read the files of `config_dir` from HA (`GET pipeline/api/pipeline` through ingress, as `59-spike/ha.py` does) into
  `E:\src\alloy-blocks-85\original\` (outside the repository).
- Find the repeated runs of stages in every `loki.process`, not only those which one sample of **Make block** finds
  (`docs/tasks/81-check/real.mjs` is the starting point). Propose which become blocks, their names, parameters and slots.
- Write `blocks/<id>.stages` and the changed files to `E:\src\alloy-blocks-85\proposed\`.
- Report to the user in chat (in Russian): per block what it does, how many places and lines it replaces, its parameters
  and slots; what is better left as it is and why.
- Out: writing anything to HA (a separate approval, after the report), changes of the add-on code, blocks inside blocks
  (the expander refuses `stage.use` in a definition or a slot), the general rules of the pipeline.

## Constraints
- HA is read-only. No address, token or line of the user's configuration goes into the repository; the copy and the
  report with config text stay in the work folder.
- The expansion of `proposed` equals `original` by stage type, attributes and inner blocks (comments and layout aside).
  A difference which a simpler block would need is not made: it is listed for the user to decide.
- Comments lost by a replacement are listed.

## Verification
- In `backend/`: `go run . expand E:\src\alloy-blocks-85\proposed <out>` succeeds.
- A structural comparison of `<out>` with `original`, per component: no difference. The script is kept in the work folder.
- `alloy validate <out>` passes (stock Alloy, if the patched one is not available; name which one ran).
- Cannot run here: the patched Alloy on HA.

## Definition of Done
- [ ] Proposal in the work folder, comparison and `alloy validate` green, counts written down here.
- [ ] Report given to the user.
- [ ] `00-index.md` and `HANDOFF.md` updated.
