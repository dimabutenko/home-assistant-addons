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
- [x] Numbers, matching method and recommendation written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Result (2026-12-25)
Yes: the dry run takes 50 lines in one run and every result matches its line. The limits of today's run are too low for
the real `journal` pipeline.

### How it was run
Alloy 1.23.0 (official build, Windows), the same prefix configs as `backend/dryrun_stages.go`, `GOMEMLIMIT` 256 MiB.
`journal` pipeline as on HA (read with `GET /api/pipeline`, not in the repository): 49 KB, 46 top-level stages, 304
inside `stage.match` blocks. Made-up lines; "all" = spread over every container that a selector names.

```
cp docs/tasks/33-spike/spike_test.go backend/     # remove it after the run
cd backend
SPIKE_ALLOY=<alloy binary> SPIKE_PIPELINE=<file with one loki.process> go test -run Spike -v -timeout 60m
```
Without `SPIKE_PIPELINE` only the small pipeline and the `multiline` check run. Windows only (memory is read from the
Windows API).

### Numbers
Small pipeline (match, drops, `label_keep`, rewritten line; 10 prefixes in 2 runs): 1 / 10 / 50 lines took
4.4 / 6.9 / 9.5 s, peak 128 / 126 / 126 MiB.

`journal`, batch of 10 prefixes unless said otherwise:

| Lines | Containers | Runs / prefixes | Total | Of it waiting for lines | Peak |
|---|---|---|---|---|---|
| 1 | all | 9 / 77 | 22 s | 9 s | 158 MiB |
| 10 | all | 16 / 147 | 44 s | 16 s | 205 MiB |
| 50 | all | 25 / 241 | 148 s | 89 s | 288 MiB |
| 50 | all, no pruning | 25 / 241 | 150 s | 89 s | 296 MiB |
| 50 | 3 | 12 / 102 | 61 s | 43 s | 187 MiB |
| 50 | all, batch of 5 | 50 / 241 | 259 s | 172 s | 220 MiB |

- The cost is in the prefixes, not in the lines: more lines enter more `stage.match` blocks. A batch
  with a dropped or missing line also waits `dropWait` (2.5 s) on top of the 1 s flush of the debug stream.
- "Pruning" leaves out of later prefixes the top-level matches that no line entered. It gains little in the worst case.
- Alone against in the sample: 0 differences for all 50 lines of the small pipeline and for 2 lines of `journal`.
- Not measured: the HA host (slower than this PC, short of memory), Linux RSS (the numbers are the Windows peak working
  set), the page, real captured lines.

### Matching
- A structured metadata entry `__dr_line` = number of the line, sent in the push (`values: [time, line, {...}]`). It stays
  through label removal and line rewrites, takes no part in selectors, and the backend removes it from the results.
- One stream per line in the push, with the line's own labels.
- Not the order of the stream: `[IN]` and `[OUT]` are written by different goroutines.
- Missing from `[OUT]` = dropped by this stage, **except at `stage.multiline`** (also inside a match): it joins lines and
  the result keeps the marker of the first one. Count those as "joined". The lines of a sample need not be neighbours in
  the real log, so a join in a sample may be artificial; say so in the page.
- The stream must be split with care: a line may contain `|;|[OUT]: `. Join the pieces until a whole message parses
  (`messages` in the spike).

### Recommended design
- Keep the prefix method: one run per batch of 10, all lines in one push. Done when every line is in and out, or
  nothing new for `dropWait`.
- Return per stage the counts (reached, changed, dropped, joined) and the numbers of those lines; the full entry of a
  line only on request (241 prefixes x 50 lines is too much to send and show).
- `maxRuns` (150) and the 120 s limit are too low for a sample (241 prefixes, 148 s on this PC): raise them for samples
  and run as a job that reports progress and can be cancelled, not as one long request.
- Before/after comparison: reuse the results of the prefixes before the first changed stage, run only the rest again.
- Memory: a batch of 10 peaked at 288 MiB and a run is refused below 300 MiB available, a thin margin. Use a batch of 5
  for samples over some size, or pick the size from the free memory; measure on HA first.
- Offer a sample from one container: it is 2-3 times cheaper.
