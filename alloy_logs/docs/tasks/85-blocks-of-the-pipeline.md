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
- [x] Proposal in the work folder, comparison and `alloy validate` green, counts written down here.
- [x] Report given to the user.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Result (2026-12-28)
Work folder `E:\src\alloy-blocks-85\`: `original/`, `proposed/`, `make.py` (builds `proposed`), `compare/` (Go, Alloy parser).

| Block | Parameters | Places | Lines in the places (before -> after) |
|---|---|---|---|
| `mask_secrets` | none | 2 | 37 -> 3 |
| `join_lines` (slot `after_join`) | `firstline`, `max_lines`, switches `mark_exceptions`, `mark_traceback`, `unmark` | 21 | 264 -> 117 |
| `level_marks` | `debug`, `warn`, `error`, `critical` (all optional) | 20 | 514 -> 101 |
| `keyword_levels` | `label` | 3 | 78 -> 9 |

- Files: journal pipeline 1327 -> 725 lines, syslog 305 -> 282, push 239 -> 201; four definitions of 128 lines together.
- `alloy-graph expand` succeeds; comparison: 11 components, 1274 items, no difference (a changed `max_lines` is reported).
  Five selectors write a printable character as itself instead of its LogQL `\u` escape: the same filter.
- `alloy validate` passed: stock 1.23.0 and the local patched Windows build of task 71. Not run: the patched Alloy on HA,
  lines through either pipeline.
- Eight comments are not kept in the places: the definitions say the same.

## Written to HA as an example (approved by the user in chat, 2026-12-28)
Only `mask_secrets` and `keyword_levels` (`example/` in the work folder), one `PUT /api/file` through ingress; HA files
equalled `original/` just before. Before the save: comparison no difference, `alloy validate` (stock and patched) passed.
After: status 200, both definitions listed without errors, files equal `example/`, not stale, ready and healthy, all 11
components healthy, last load successful, sent entries grow, none dropped. Not looked at: the page. `original/` is the copy
from before the save. The other two blocks are not written; `proposed/` holds all four.
