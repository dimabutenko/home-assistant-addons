# 61 — Spike: live debugging of every stage

**Goal:** know whether the patched Alloy can publish the result of every `loki.process` stage to live debugging, so that
the debugger shows the steps of real lines with no replay.

## Scope
- A prototype patch in `61-spike/` (not in `alloy-patches/`): an ID per entry and a message per stage, nested
  `stage.match` stages included.
- Dropped lines, `stage.multiline`, message volume, CPU cost with and without a watcher, on the real `journal` pipeline.

## Constraints
- Home Assistant is only read. Real lines and the real pipeline stay in a temporary folder and are never printed.
- The live debug streams are not opened: stock Alloy can crash when one is closed.

## Verification
The measurements below, with a patched Alloy on Windows.

## Definition of Done
- [x] Numbers and recommendation written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Result (2026-12-27)
**It works.** The recording can hold the steps of real lines with no replay.

`61-spike/per-stage.patch` (on top of patches 1-3) wraps the `next` function of every stage, gives an entry an ID when it
enters the pipeline and somebody watches, and publishes `[STEP <path>] id=N` plus the line, labels and extracted values
which the stage changed. Paths are stage numbers, `31.2` inside a `stage.match`. `ALLOY_TRACE` = `delta` or `full`
(spike only). Pipeline tests of 1.23.0 pass with it. The flag `loki.pipeline-v2` path is not wired.

Run: `fetch.py` and `measure.py rates|trace`, then `analyze.py`, from a temporary folder with `59-spike/ha.py`, the
prototype binary and the `*.alloy` files of the add-on in `live/` (paths are set at the top of the scripts).

### Real `journal` block (356 `stage` blocks, 47 top level), 8075 recent lines of 31 sources, Windows
A line runs about 70 stages: 70 messages, **4 KiB with changed fields only, 33 KiB with full copies**.

| Lines/s | off, watched | delta, not watched | delta, watched | full, watched |
|---|---|---|---|---|
| 50 (CPU, % of a core) | 0.2 | 0.4 | 1.8 | 1.6 |
| 300 | 4.9 | 4.1 | 15.9 | 24.8 |

- No cost without a watcher beyond noise (off and not watched: 3.9 % at 300 lines/s). `[OUT]` counts equal with tracing on
  and off.
- Single pushes of 200, 1000 and 5000 lines: the stream did not overflow (reader on the same PC).
- 2000 lines: all accounted for. 1877 reached the last stage and `[OUT]`; the rebuilt final line was equal in all 1752
  compared (ASCII, no backslash). 123 stopped before the `multiline` stage: joined into an earlier entry.
- Of 136,437 steps 16,398 changed something: most messages only say "passed" (`match` 96,267, `replace` 13,803).
- Memory of the process: no clear difference (141-178 MiB in all runs).

### Drops and multiline (made-up lines)
A dropped line ends its steps before the stage which drops it: at top level, inside `stage.match`, and for
`action = "drop"`. The page finds that stage from the configuration (the next one; a `match` with nested stages cannot
drop by itself, so it is the first inside). A line joined by `multiline` ends the same way; the joined entry keeps the ID
of the first line. No `drop` stage fired on the real lines.

### Not measured
The HA host (arm64, slower), Linux, a slow reader, a config reload while traced.

### Recommendation
Build it as patch 4, with these changes to the prototype:
1. Steps only for a watcher who asks (own data type, a query parameter of the debug stream). Otherwise the stock live
   debugging page gets 70 messages per line.
2. `multiline` says which entry a held line joined.
3. Machine-readable messages (JSON) instead of the ad hoc text.
4. Keep "changed fields only". A recording of 8 MiB then holds about 1600 lines (estimate from the sizes above).

Replay of pasted lines then needs one temporary Alloy with the whole pipeline once. Not tried. Upstream this is a feature:
an issue comes first (their contributing guide).
