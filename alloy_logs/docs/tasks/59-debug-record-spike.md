# 59 — Spike: record the live debugging streams and replay selected lines

**Goal:** know whether the debugger can keep a history: the add-on records the live debugging streams into a memory ring
buffer on a button, and selected lines are replayed in one push, so that `stage.multiline` joins them.

## Scope
- Losses, CPU and memory of recording; joining of selected lines; replay time of 1, 5 and 20 lines.
- A throwaway harness in `59-spike/` (run from a temporary folder that holds the binaries, `cfg/` with the `*.alloy` files
  and `journal.alloy`, the `loki.process "journal"` block). No change of the add-on code.

## Constraints
- Home Assistant is only read. Real lines and the real pipeline stay in a temporary folder and are never printed.

## Verification
The measurements below, on the live add-on (0.31.0) and with Alloy 1.23.0 on Windows.

## Definition of Done
- [x] Numbers and recommendation written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Result (2026-12-27)
Recording is cheap enough. Two things block the design: **closing a debug stream can crash Alloy**, and replay through
the sample run is too slow to step through interactively.

### Crash on closing a stream
`internal/web/api/api.go` (1.23.0, and upstream `main` on this date) runs `close(dataCh)` before `DeleteCallback`, so a
pipeline goroutine may send on the closed channel: `panic: send on closed channel` (`api.go:297`). `crash.py` (lines of
200 bytes pushed flat out, a stream opened and closed in a loop): 6 of 6 runs ended with Alloy dead, after 53 to 473
closes. With lines of 20,000 bytes one run survived 500 closes. At the live rate (a few lines a second) it is unlikely,
and the stock live debugging page has the same exposure. Fix: swap the two calls (`DeleteCallback` waits for running
callbacks). Not built or tested. No issue found upstream by a title search.

### Recording on the live add-on
All 10 components with live debugging, recorder on the PC through ingress, 5.5 min between two baselines:

| Phase | Alloy CPU, % of a core | Container CPU | Container memory |
|---|---|---|---|
| before | 0.53 | 0.60 | 97 MiB |
| recording | 0.60 | 0.67 | 101 MiB |
| after | 0.59 | 0.65 | 83 MiB |

- No difference beyond noise. 763 messages, 763 KB (about 2.3 KB/s; 8 MiB would hold about an hour at this rate).
- Losses could not be counted live: the journal counter is taken after the source's relabel rules. Alloy and the add-on
  did not restart, no throughput warning in the log tail.
- Through ingress `loki.process.journal` messages arrived up to 2.4 min late. Cause not checked (buffering on the way
  is assumed). The add-on's own recorder would read `127.0.0.1:12346`; a page that reads the stream would see the lag.

### Recording under load (Windows)
The real `journal` stages, recorded lines (mean 204 characters), one component's stream, 8 MiB ring (`load.py`).

| Lines/s | Alloy CPU without / with | Lost | Ring holds |
|---|---|---|---|
| 10 | 0.9-1.6 % / 0.5-1.6 % | 0 | all of 20 s |
| 100 | 1.8-3.2 % / 1.5-1.9 % | 0 | all of 20 s |
| 5,000 | 90 % / 94 % | 0 | about 2 s |
| 11,600 (the most reached) | 163 % / 197 % | 0 | under 1 s |

- Single pushes of 1,000, 10,000 and 50,000 lines: nothing lost.
- Alloy memory unchanged (within 3 MiB above 100 lines/s; up to 15 MiB more on the first low-rate run). Recorder
  (Go): 4 µs of CPU per line, 23 MiB of heap with the 8 MiB ring.
- A line gives two messages (`[IN]`, `[OUT]`) of about 400 bytes each, so 8 MiB holds about 10,000 lines.
- Not measured: the HA host under load.

### Multiline
`multi.py`, made-up lines, `max_wait_time` default, 1 s, 2 s, 5 s: lines pushed together are joined, per label set, also
interleaved ones; continuation lines with no first line pass as they are. The runner already sets `max_wait_time` to
100 ms (`shortMultiline`), so the last block arrives in time. Because of that, and because all lines arrive at once,
**selected lines are joined even if minutes apart or not neighbours in the log**: the page must say so.

### Replay time (Windows, real `journal` pipeline, recorded lines, three places of the recording)
| Lines | Today (batches of 10 and 5) | All prefixes of a level in one Alloy |
|---|---|---|
| 1 | 10-27 s | 14-17 s, peak 340-347 MiB |
| 5 | 10-27 s | 14-17 s, peak 342-361 MiB |
| 20 | 42-94 s | 16-28 s, peak 356-389 MiB |

Memory of today's batches: 158-288 MiB (task 33, not measured again). Not measured: the HA host, which is slower.

### Recommendation
1. Recording on a button: yes. One ring of 8 MiB, the streams of the sources and `loki.process` inputs.
2. First patch the crash (`alloy-patches/0003`, patch level 2) and offer it upstream. Without it, stopping a recording
   can restart log collection.
3. Do not build stepping on the prefix method. Next spike: let the patched Alloy publish every stage's result to live
   debugging. The recording would then hold the steps of real lines with no replay, and a replay of pasted lines would
   need one temporary Alloy with the pipeline once. Not tried.
