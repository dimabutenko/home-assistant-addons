# 35 — Sample dry run: page

**Goal:** on the stage page the user runs the captured lines together and sees on every stage how many of them reached
it and were changed, dropped or joined; a click on a number shows those lines, a click on a line shows what each stage
did with it.

## Scope
- `ui/src/model/sampledryrun.ts` (with tests), `useStageDryRun.ts`, `StageDryRun.tsx`, `Capture.tsx`, the stage tiles and
  `style.css`.
- In the dry run panel, when lines are captured: **Run all (N lines)** beside the run of one line.
- A filter of the sample by the value of a label that a selector names (for example one container): a sample of one
  container is 2-3 times faster. The run takes the filtered lines, each with all its captured labels.
- While running: progress (`done` of `total` prefixes, polled every 2 s) and **Cancel**. Closing the side panel keeps the
  job; leaving the component cancels it.
- Result: on each tile `reached N · changed · dropped · joined` (only non-zero parts), unmatched and not checkable as
  today. The panel lists the lines of the chosen number; picking a line shows it with the existing per stage view.
- A result of other stages or lines is marked as outdated, as today. A failed or cancelled run shows its error and the
  counts it has, marked as incomplete.
- A note where `stage.multiline` joined lines: the lines of a sample need not be neighbours in the real log, so such a
  join may not happen there.
- Version 0.27.0, CHANGELOG, DOCS (with the measured time and memory), ARCHITECTURE.
- Out: comparison of two runs (task 36), typed or pasted samples, storing a sample, a live feed on source pages.

## Constraints
- CSP `default-src 'self'`, relative URLs, no new dependency. Captured lines stay in the memory of the tab.
- The one-line dry run keeps working as it does.
- The API is that of task 34.

## Verification
`cd ui && npm test && npm run build`, `python tests/test_addon.py`. In headless Edge behind the CSP against the backend and
a local Alloy 1.23.0: capture syslog lines, run them all, filter, cancel a run, open a line, 420 px width. Cannot run
here: journal and push capture (patched build, Linux only), nginx, the Docker image, HA.

## Definition of Done
- [x] Checks green; version, CHANGELOG, DOCS and ARCHITECTURE updated; `addon-check` done.
- [x] Committed; `00-index.md` and `HANDOFF.md` updated.
- [ ] On HA (the user, after an approved push): 50 captured `journal` lines; duration and peak memory written here, and
  the batch size of task 34 confirmed or changed.

## As built (2026-12-25)
- While one line of a sample is picked, the stages show that line instead of the counts (**Back to the counts**).
  Lines can be opened when the run has ended.
- A stage that a cancelled or failed run did not try has no numbers; in a finished run it says **not reached**.
- The filter keeps its value over a new capture while some line still has it.
- The one-line **Run** is disabled while a sample runs (the backend allows one dry run at a time).
- Verified in headless Edge behind the CSP, against the backend and a local Alloy 1.23.0 with a syslog source and a
  made-up pipeline of 46 prefixes (50 lines, 47 s, Windows): capture, run all, close and reopen the panel, numbers,
  a line, filter, cancel, one-line run, leaving the page, 420 px. Not run: a failed job, nginx, the Docker image, HA.
- Seen there, not changed: the first stage inside a `stage.match` can count as changed (extracted values only), because
  Alloy adds the labels to the extracted values again inside a match. The one-line dry run shows the same.

## On HA (0.27.0, add-on log read 2026-12-25)
| Run all | Prefixes | Duration | Peak memory |
|---|---|---|---|
| 19 lines | 20 of 20 | 24.0 s | 194 MiB |
| 50 lines | 20 of 20 | 24.0 s | 194 MiB |

- Both ended `done`. The log does not name the component. 20 prefixes is far from the 241 of `journal` in the spike, so
  the check of 50 `journal` lines stays open.
- Batch of 5: not changed; to be confirmed by the `journal` run.
- Estimate, not measured: at the same 1.2 s per prefix, 241 prefixes take about 290 s (job limit 10 minutes).
