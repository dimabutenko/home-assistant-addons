# 96 — Keep the lines while Loki is down (WAL, patch 7)

**Goal:** everything that enters Alloy during a Loki outage reaches Loki afterwards, also when Alloy restarts during the
outage. Ticket 355. Approved by the user (full variant), 2026-12-28.

## Why (v1.23.0 sources read; `E:\src\alloy-review\waltest.py` on stock Alloy: 0/5 lines after a restart)
- `loki.write` defaults drop a batch after 10 retries (about 8 min, computed).
- With the WAL, `wal/watcher.go` `run()` starts at the first segment **after** the saved one, but
  `client/internal/savepoint/tracker.go` saves a segment whose queue is empty while the writer still appends to it.
- A new segment starts only on an Alloy start or at 128 MB (`wlog.DefaultSegmentSize`, `wal/wal.go`).

## Scope
- `alloy-patches/0007-*`: replay starts at the saved segment itself (`findNextSegmentFor(savedSegment-1)`), with a Go
  test. `release.env` `PATCH_LEVEL=5`; add the WAL packages to the tests of `.github/workflows/build-alloy.yml` and name
  the patch in its release notes. The approval said "patch 0004": that number and 0005, 0006 are taken.
- `run.sh`: `--stability.level=experimental` for `alloy run`, and for `alloy validate` if it needs it. Same for
  `backend/save.go` (`alloy validate` of a UI save) and, if their configs can hold `wal`, `backend/dryrun*.go`.
- `config.yaml`: `backup_exclude` for the whole `alloy/loki.write.default/` (WAL and savepoint together; check the path
  and pattern on HA). Proposed, not yet told to the user: a restored old WAL would only replay old lines, and a kept
  savepoint without its WAL would make the next replay skip lines.
- After the release of the binary: `Dockerfile` (level and sha256), `CHANGELOG.md`, version, `ARCHITECTURE.md`
  (Patched Alloy, the WAL), `DOCS.md`.
- After the release of the add-on, with approval: the pipeline `00-write.alloy` on HA gets
  `max_backoff_retries = 0` in `endpoint` and `wal { enabled = true  max_segment_age = "168h" }`.

## Constraints
- Release needs a push; saving the pipeline to HA comes after the release: ask for both. Closing the ticket: ask.
- Disk: segments are kept 168 h whether sent or not. Estimate the size per week (snappy) before the release.

## To test with a real Loki (not with an Alloy receiver)
- The replay sends the whole saved segment again, that is everything since the previous Alloy start. Expected, not
  verified: Loki rejects lines older than 168 h (`reject_old_samples`) and lines more than 1 h behind the newest of
  their stream ("entry too far behind") with 400, still stores the valid lines of the request, and Alloy logs the batch
  as dropped. Verify that no new line is lost in such a mixed batch, what is logged and counted, and whether a resent
  line is shown once. If the noise or the load is bad (HA Loki has hit its ingestion rate limit before), tell the user
  before going on.
- Loki binary: not in winget; take the official release of the version the HA add-on runs (`71dadad1_grafana-loki`
  5.0.6, Loki version to look up) into a new folder under `C:\temp`.

## Verification
- Go tests of the patched `wal` and `client` packages; `tests/test_addon.py`; `go test ./...` in `backend/`.
- Patched Alloy for Windows, `waltest.py` with `ALLOY` pointing to it: 5/5 for no restart, `term` and `kill`; then the
  Loki cases above. `alloy validate` of a config with `wal`, with and without the stability flag.
- On HA after the release: components healthy, lines flow, `loki_write_wal_savepoint_last_saved_segment` in `/metrics`.

## Definition of Done
- [x] Checks green, results written here.
- [x] Binary `v1.23.0+alloylogs.5` released, the add-on pins it.
- [x] Pipeline saved on HA and checked; `00-index.md`, `HANDOFF.md` updated. Ticket 355: waits for the user's approval.

## Decided by the user, 2026-12-28 (after the first tests; rotation implemented, the 96 h go into the pipeline)
- Patch 0007 also starts a new WAL segment every 10 minutes (only when something was written since the last one; `WAL.NextSegment` exists).
  Why: the replay sends the whole saved segment again, and Loki answers 400 to lines more than 1 h behind the newest of
  their stream. With short segments the resent lines stay inside that window (expected, to be verified with
  `lokitest.py`: no 400 and no dropped entries after a restart with old lines sent before). Go test; `PATCH_LEVEL`
  stays 5 (not released).
- `max_segment_age = "96h"` instead of `"168h"` in the pipeline on HA: outages of up to 3 days must be covered.
- Not taken: a larger `max_chunk_age` in Loki (memory), hiding the error (would hide real losses).

## Results (2026-12-28)
- Written and committed: patch 0007, `PATCH_LEVEL=5`, workflow tests, `--stability.level=experimental` on `alloy run`,
  `backup_exclude: */alloy/loki.write.*`. Not pushed. `Dockerfile`, `CHANGELOG.md`, version, `ARCHITECTURE.md`,
  `DOCS.md`: after the release of the binary.
- `alloy validate` accepts `wal` without the flag, `alloy run` does not. `backend/` needs no change: dry runs hold no
  `loki.write`.
- Go tests of `wal`, `client`, `savepoint` pass; the two replay tests fail without the fix. `tests/test_addon.py`,
  `go vet`, `go test ./...` in `backend/` pass. All seven patches apply to a clean v1.23.0.
- `waltest.py`, patched Windows build (from `collector/`, `CGO_ENABLED=1`): 3/3 and 5/5 for no restart, `term`,
  `kill`, and `max_segment_age = "10s"`.
- Real Loki 3.7.11 on Windows (HA version and limits, `lokitest.py`): `term`, `kill`, and three restarts within one
  outage with 60 000 lines (about 13 MB): every line stored once, none lost. The savepoint did not move past unsent
  data: a batch cancelled by shutdown is not reported as sent.
- Resent old lines: Loki answers 400 (`entry too far behind`), stores the valid lines of the same request, Alloy logs
  `final error sending batch ... dropping data` and counts the **whole** batch in
  `loki_write_dropped_entries_total{reason="ingester_error"}` (14 counted, 3 sent, all 14 in Loki). After a restart that
  counter and log line do not mean loss. Say so in `DOCS.md`.
- A restart logs `error tailing WAL ... cannot find the file` once or `failed to flush all queues during shutdown`
  while Loki is down; lines were not lost.
- Known gap, not fixed: with no savepoint yet (WAL enabled and nothing ever sent) a restart still reads only the last
  segment.
- Not checked: the `backup_exclude` pattern on HA (matched only as `PurePath.match`, the way Supervisor applies it),
  the disk use of 168 h of segments, the arm64 build.

## Results of the segment rotation (2026-12-28)
- Patch 0007: the WAL writer starts a new segment every 10 minutes if it wrote to the current one (commit `ca82f0f`).
  Go tests of `wal`, `client`, `savepoint` pass, with `TestWriter_RotatesSegments`; all seven patches apply to a clean
  v1.23.0. A closed segment is padded to a multiple of 32 KB.
- `waltest.py` 4/4 scenarios without loss; `lokitest.py` `term`, `kill`, `twice 60000`: every line stored, none lost
  (the 400 there is for the lines pushed with a time hours in the past).
- Lines ageing in real time, scaled (rotation 30 s, `max_chunk_age` 4m, so a 2 min window): with rotation no 400 and no
  dropped entry after `term`, `kill` and a restart during an outage; the control build without rotation got 400 and 30
  dropped entries. Both stored every line once.
- The same with the real values (rotation 10 min, 1 h window, `agetest.py`, 75 min): no 400 and no dropped entry after
  `term`, `kill` and a restart during an outage, 246 of 246 lines stored once; the control got 400 and 225 dropped entries.
- Released with the user's approval: `alloy-v1.23.0-patch5` (`main` at `cbe05ce`). Add-on 0.37.0 pins it.
- Disk, estimate: 241 bytes per line in the WAL (5000 real lines of Home Loki); 16k-46k lines a day on three of the last
  four days, 124k on the fourth; with padding about 30-60 MB for 96 h, up to about 150 MB at the noisy day's rate.

## Checks on HA (2026-12-28, add-on 0.37.0, Alloy `v1.23.0+alloylogs.5` arm64)
- Before the change: started, no warning or error since the start, `/-/healthy`, 11 of 11 components healthy, lines in
  Loki, no retried or dropped entry.
- `00-write.alloy` saved with the user's approval (`max_backoff_retries = 0`, `wal`, 96 h). Components healthy, sent
  entries grow, no retry, no dropped entry, no writer failure, no warning in the log.
- `loki_write_wal_savepoint_last_saved_segment` present. After 10 minutes a second segment started and the savepoint
  moved from 0 to 1. Folder `/data/alloy/loki.write.default/wal` with segments and `remote/savepoint.json`, 104 KB after
  12 minutes.
- Backups (Supervisor source on the host read): the folder itself matches `*/alloy/loki.write.*`, and
  `securetar.atomic_contents_add` does not descend into an excluded folder (the files alone would not match). Not checked
  in a real backup.
- Not checked on HA: a real Loki outage, an Alloy restart with the WAL on.

## Working folder
`C:\temp\alloy96` (may be cleaned up): `alloy\` (patched sources), `alloy.exe`, `loki\`, `waltest.py`, `lokitest.py
[term|kill|twice] [bulk lines]`.
