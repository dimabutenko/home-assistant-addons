# 27 — Dry run of stages: backend

**Goal:** an endpoint takes the text of a `loki.process`, one log line and its labels, and returns what the entry is after each
stage, or the stage that drops it.

## Scope
- Uses the runner and the guard of task 26.
- Config: `loki.source.api` on localhost forwards to one `loki.process` per prefix (stages 0..N); stages inside `stage.match`
  get a prefix each. Results are read from `/api/v0/web/debug/loki.process.<name>` (`livedebugging` enabled): a raw stream,
  messages end with `|;|`, flushed once a second, `[IN]`/`[OUT]` with timestamp, line, labels and structured metadata.
- Prefixes run in batches (start with 10) so that the peak memory stays bounded.
- A prefix with no `[OUT]` after the wait means that its last stage dropped the line.
- Extracted values are not in the stream. Each prefix gets a last `stage.structured_metadata` with the names its stages can
  extract (`regex` groups, `json` and `logfmt` keys, `template` source and the like) under a reserved key prefix. **Not tried
  yet: check this first.** If it does not work, stop and ask the user.
- Stages without a reproducible or visible result (`limit`, `sampling`, `metrics`, `tenant`, `geoip` without its database) are
  returned as not checkable. A replacement that keeps the other results correct is decided per stage and written here.
- Check and write down: `multiline` (flush delay), `timestamp`, `output`, `pack`, `match` with `drop`.
- Out: UI (28), several lines in one run.

## Constraints
- As in task 26. The generated config holds only the parsed `stage.*` blocks and the fixed blocks above, with no output
  anywhere: nothing can reach Loki.
- The log line and the labels are not logged and not stored.

## Verification
`go vet ./... && go test ./...`, with runs against the local Alloy 1.23.0: each case of Scope, a dropped line, nested `match`,
the real `journal` pipeline (41 stages; `ALLOY_CONFIG_DIR`). Measure peak RSS and duration for batch sizes 5, 10 and 20 and with
and without `GOMEMLIMIT`; choose the values from the numbers. `python tests/test_addon.py`. Cannot run here: Linux, the Docker
image, HA.

## Definition of Done
- [ ] Checks green; measurements in `HANDOFF.md`; version and CHANGELOG updated.
- [ ] Committed; `00-index.md` and `HANDOFF.md` updated.
