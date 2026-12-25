# 33 — Spike: a sample of lines through the stage dry run

**Goal:** know whether the dry run of stages can take 50 lines in one run: duration and peak memory against one line,
and whether every result can be matched with its line. The answer decides the design of the per stage table ("of 50
lines: changed, dropped, reached") with a comparison before and after a change.

## Scope
- A throwaway experiment on this PC with a local Alloy 1.23.0, based on `backend/dryrun_stages.go`: 1, 10 and 50 lines
  through the real `journal` pipeline and a small one with `stage.match` and drops.
- Matching to try: a marker that the backend adds and removes, or the order of the stream; lines that are dropped, and
  stages that remove labels or rewrite the line, must still be matched.
- Result: numbers and the recommended design written below. No change of the add-on code.

## Constraints
- Nothing is sent to Loki; only made-up lines in the repository.
- The HA host is short of memory: report the peak of every run.

## Verification
The measurements of the runs, with the command that repeats them. Not measured: the HA host (slower than this PC).

## Definition of Done
- [ ] Numbers, matching method and recommendation written here.
- [ ] `00-index.md` and `HANDOFF.md` updated.
