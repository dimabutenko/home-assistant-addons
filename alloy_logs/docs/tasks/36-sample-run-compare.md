# 36 — Sample dry run: before and after a change

**Goal:** after changing stages the user runs the same sample again and sees what the change did: which lines end
differently and how the numbers of each stage moved. The second run does only the prefixes whose result can differ.

## Scope
- Backend: `POST api/dryrun/sample` takes `{component, base}` instead of `lines`: `base` is the id of the kept job. The
  new job takes its lines, labels and push timestamp. A prefix whose stages text equals one of the base job takes that
  result without a run. `404` when the base job is gone; the page then offers a full run.
- Backend: the counts answer of a job with a base has `outcome`: the numbers of the lines that are `changed` (final entry
  differs), `nowDropped` and `nowKept`, and for each of them the line route also answers for the base job.
- Page: **Compare** (enabled when the stages differ from those of the last finished run). Summary of the outcome, the
  affected lines with their final entry before and after, and on each tile the old number beside the new one. Stages are
  paired by the text of their block (the n-th of equal texts); a new or edited stage shows only the new numbers.
- Only the kept base and the current job stay in memory; a further comparison is against the last finished run.
- Version 0.28.0, CHANGELOG, DOCS, ARCHITECTURE.
- Out: comparing two chosen older runs, keeping results after a reload of the page.

## Constraints
- Those of tasks 34 and 35. Reuse never crosses samples: other lines, labels or timestamp mean a full run.

## Verification
`cd backend && go vet ./... && go test ./...`, `cd ui && npm test && npm run build`, `python tests/test_addon.py`. A test
with the local Alloy: change the last stage, then a middle one, then one inside a match; the reused run gives the same
answer as a full run of the changed pipeline and starts fewer temporary Alloys. In headless Edge: edit a stage, compare.
Cannot run here: nginx, the Docker image, HA.

## Definition of Done
- [x] Checks green; version, CHANGELOG, DOCS and ARCHITECTURE updated; `addon-check` done.
- [x] Committed; `00-index.md` and `HANDOFF.md` updated.
- [ ] On HA (the user, after an approved push): **Run all**, change a late stage, **Compare**; duration written here.

## As built (2026-12-25)
- The list of affected lines shows the lines; the entry before and after appears on a click (both line answers are read).
- A tile shows `before → now` only where the number differs; a stage without a pair is marked **new**.
- `404` for a base that is gone: the page says so and **Run all** is the way on. `400` for `base` together with `lines`.
- A comparison that is cancelled or fails keeps its base: the next **Compare** is against the same run.
- The `timestamp` of a comparison is that of the base, so a stage that depends on the time of the run (`now` in a
  template) keeps its old value in the reused stages and gets a new one in the stages that run.
- A comparison that reuses everything starts no Alloy and reports 0 s and no peak memory.
- Verified: `go vet`, `go test` with the local Alloy 1.23.0 (changes of the last, a middle and an inner stage, a new
  unchecked stage, no change: each the same as a full run, with fewer temporary Alloys), `npm test` (111), `npm run
  build`, `tests/test_addon.py`. In headless Edge behind the CSP with a syslog source (50 made-up lines, 4 stages):
  Run all, edit the last stage and save, Compare, open a line, a pending delete, Compare, 420 px. Not run: nginx, the
  Docker image, HA.

## On HA
Not run yet: on 2026-12-25 HA had 0.27.0 installed (0.28.0 offered), and **Compare** is new in 0.28.0.
