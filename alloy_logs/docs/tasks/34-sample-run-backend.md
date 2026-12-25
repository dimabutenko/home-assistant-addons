# 34 — Sample dry run: backend

**Goal:** the backend takes up to 50 lines with their labels and the text of a `loki.process`, runs them through the
stages as a job that reports progress and can be cancelled, and answers per stage with the numbers of the lines that
reached it, were changed, dropped or joined. Design: `ARCHITECTURE.md`, "Sample dry run"; measurements:
`33-sample-run-spike.md`.

## Scope
- New `backend/dryrun_sample.go` (with tests), routes in `backend/main.go`; `dryrun_stages.go` changes only where the
  prefix code is shared. `POST /api/dryrun/stages` (one line) behaves as before.
- API:
  - `POST api/dryrun/sample` `{component, lines: [{line, labels}]}` -> `202 {id}`; `409` while any dry run is running.
    Wrong input is refused here, before the job starts, with the rules of the one-line run.
  - `GET api/dryrun/sample/{id}` -> `{state: running|done|failed|cancelled, error, done, total, peakRss, durationMs,
    steps}`. `done`/`total` count prefixes; `total` grows when lines enter a `stage.match`. A step is `{reached, changed,
    dropped, joined, unmatched, unchecked, steps}`: lists of line numbers (index in `lines`), `unchecked` the reason,
    `steps` the inside of a match. A failed or cancelled job keeps the steps it has.
  - `GET api/dryrun/sample/{id}/lines/{n}` -> the answer of the one-line run for line `n` (`{input, steps}`), so the page
    reuses its view of a stage. The counts answer holds no entries.
  - `DELETE api/dryrun/sample/{id}` -> cancels; the temporary Alloy is stopped before the lock is released.
- Matching: structured metadata `__dr_line` = number of the line, one stream per line, one push per run. The marker is
  removed from every answer. Never match by the order of the debug stream. Split the stream so that a line containing
  `|;|[OUT]: ` still parses (`messages` in `33-spike/spike_test.go`).
- A run is complete when every component has every line in and out, or nothing new for `dropWait`.
- Meaning of the counts:
  - A line reaches a stage when no earlier stage dropped it and, inside a match, when it entered that match. Lines that
    pass a wrapped prefix without entering the match are not counted there.
  - `changed`: line, labels, structured metadata, timestamp or extracted values differ from the entry before the stage.
  - `dropped`: missing from the output. At `stage.multiline`, also inside a match, a missing line is `joined` instead;
    it goes no further, and the line that keeps its marker carries the joined text.
  - `unmatched`: reached a `stage.match` whose selector did not match.
- Limits of a sample: 50 lines, 128 KiB of lines together, 600 prefixes (`journal` needs 241), 10 minutes for the job,
  60 s for one temporary Alloy, batch of 10 prefixes for up to 10 lines and of 5 above that.
- The job lives in memory only. One job is kept: it is dropped when the next one starts or 15 minutes after it ended. A
  running job that nobody has asked about for 60 s is cancelled (the tab was closed).
- Out: the page (task 35), reuse of results between jobs (task 36).

## Constraints
- Same runner and guards as today: one dry run at a time, `GOMEMLIMIT`, `oom_score_adj`, the memory check before every
  temporary Alloy, the allow-listed environment, no output in the config.
- The host is short of memory: entries that a stage did not change are stored once, not once per prefix.
- Lines, labels and messages of Alloy are never logged or written to disk; the log gets counts, duration and peak.
- No new dependency.

## Verification
`cd backend && go vet ./... && go test ./...` and `python tests/test_addon.py`. Tests with the local Alloy 1.23.0 (skipped
without it, as the current ones): 10 lines through match, drops, `label_keep`, a rewritten line, `multiline`, a line with
`|;|[OUT]: `; the answer for each line equals the one-line run of it; cancel leaves no Alloy process and frees the lock.
Check that no stage of this Alloy that removes structured metadata loses the marker; if one does, report that stage as
not checkable. By hand: 50 made-up lines through a pipeline of the size of `journal`, write duration and peak here.
Cannot run here: the Linux memory guards on a real host, HA.

## Definition of Done
- [x] Checks green, API as above, numbers of the run by hand written here.
- [x] Committed (no version change: nothing is visible until task 35).
- [x] `00-index.md`, `HANDOFF.md` and, if the API differs, `ARCHITECTURE.md` updated.

## As built (2026-12-25)
The API is as above, with these details for task 35:
- The five lists of a step are always arrays; `unchecked` and `steps` are left out when empty. A step appears once its
  prefix is done, so a running job has a growing list. A stage that no line can reach is counted in `done` without a run.
- `DELETE` answers `200` with the status, after the temporary Alloy is gone. An unknown or dropped id, or a line number
  out of range: `404`.
- The line answer is `{input, steps, peakRss, durationMs}`; a step of a joined line is `{dropped: true, joined: true}`.
- A missing line at a `stage.match` is counted as `joined` when a `stage.multiline` inside it joined the line. Until the
  inside has run, a running job shows it as `dropped`.
- Marker: its value is one character per line (`0-9A-Za-z`). With two digits, `stage.truncate` of structured metadata
  with `limit = "1B"` cut "10" to "1". 1B is the smallest limit Alloy accepts, so no stage is reported as not checkable.
  `structured_metadata_drop` takes names, and names starting with `__dr_` are refused; `label_drop`, `label_keep`,
  `labels` and `pack` keep the marker.

## Run by hand (2026-12-25, this PC, Windows, Alloy 1.23.0)
The `journal` pipeline of HA (read through the ingress API, 50 KB, not in the repository), 50 made-up lines over the
containers its selectors name, batch of 5: **243 prefixes, 269 s, peak 229 MiB** (peak working set of the temporary
Alloy, sampled from outside), status answer 31 KiB.

```
cd backend && ALLOY_CONFIG_DIR=<folder with the pipeline> DRYRUN_SAMPLE=1 go test -run DryRunSampleReal -v .
```

Not run: the Linux memory guards on a real host, HA. HA is slower than this PC, so `journal` may come close to the
10 minute limit of a job there.
