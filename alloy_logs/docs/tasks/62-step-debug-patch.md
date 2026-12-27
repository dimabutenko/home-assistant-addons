# 62 — Alloy patch 4: live debugging of every stage

**Goal:** a debug stream of `loki.process` can be asked for the result of every stage, per entry, in machine-readable
form. The stock stream and graph stay as they are.

## Scope
`alloy-patches/0004-loki-process-step-debugging.patch`, on top of 0001-0003, from the prototype `61-spike/per-stage.patch`.

### Request
- `GET /api/v0/web/debug/<component>?steps=1`: the stream carries only step messages. `sampleProb` is ignored.
- Without the parameter: exactly today's messages, never a step.
- Steps are produced only while such a watcher exists. A stock page or the graph watching the component costs nothing
  extra.
- New data type `loki_log_step`; the livedebugging service knows which callbacks want it. The graph handler ignores it.

### Messages
One JSON object per message, delimiter `|;|` as today. A `|;|` inside a string is written `|\u003b|`, so a log line
cannot break the framing.

```json
{"gen":1,"id":5,"n":0,"stage":"0","time":"…","line":"…","labels":{},"meta":{},"extracted":{}}
{"gen":1,"id":5,"n":1,"stage":"1"}
{"gen":1,"id":5,"n":2,"stage":"2.1","extracted":{"level":"info"}}
{"gen":1,"id":6,"n":7,"stage":"5","into":4}
{"lost":12}
```

| Field | Meaning |
|---|---|
| `gen` | Number of the pipeline built by the component; changes on a reload with changed stages |
| `id` | Entry, unique while the component lives, shared by all watchers |
| `n` | Number of the message of this entry, from 0; a gap means a lost message |
| `stage` | `0` is the entry as it came in; else stage numbers from 1, `31.2` inside a `stage.match` |
| `time`, `line`, `labels`, `meta`, `extracted` | Only when changed; the whole value. `meta` is the structured metadata. All are in message 0 |
| `into` | `stage.multiline` joined this entry into entry `into`; no more steps of `id`. `0`: the block began unwatched |
| `lost` | The handler's buffer was full and this many messages were not sent |

- The step stream has a buffer of 10,000 messages (stock: 1,000).
- An entry is traced if a watcher exists when it enters the component.
- A dropped entry ends without a message, as in the spike; the page finds the stage from the configuration.
- An entry which reached the last top-level stage left the component.
- `multiline`: a block takes the `id` of its first line. In the prototype a block which continues after `max_lines` or
  `max_wait_time` takes the `id` of the earlier block's start line; this must not happen.

## Constraints
- No change of behaviour of the pipeline, its metrics or the stock streams.
- The `loki.pipeline-v2` path is not wired (experimental flag, the add-on does not set it): no steps there.
- `PATCH_LEVEL` stays 2: patch 2 was never released, so 0003 and 0004 go out in one release and the `Dockerfile` stays
  one level behind.
- Not here: the debugger page, the `Dockerfile`, the add-on version, the release, anything upstream. No push.

## Verification
- Go tests in the patch: framing with `|;|` in a line; stock stream without steps; step stream with only steps; no step
  produced without a step watcher; dropped entry; nested `match`; `multiline` `into`, `max_lines`, `max_wait_time`, unique
  ids; change of each of the five fields.
- Upstream tests of `loki/process`, `service/livedebugging`, `web/api` pass; the first three added to
  `.github/workflows/build-alloy.yml`.
- Windows, patched build, the `61-spike` scripts adapted to JSON, real `journal` pipeline: `[OUT]` counts equal with and
  without a step watcher; rebuilt final lines equal; CPU at 50 and 300 lines/s without watcher, stock watcher, step
  watcher; `lost` under a slow reader.
- Not covered: arm64, Linux, the HA host.

## Definition of Done
- [x] Patch applies after 0001-0003 on the pinned tag; tests pass.
- [x] Measurements written here.
- [x] `ARCHITECTURE.md` (Patched Alloy) describes the stream; `00-index.md` and `HANDOFF.md` updated.

## Result (2026-12-27)
Built as `alloy-patches/0004`. One addition to the spec: `stage.cri` joins partial lines too, so it reports `into` in the
same way (here the earlier part goes into the later one). CI also tests `service/livedebugging` and `loki/process/...`.

Windows, Go tests of `loki/process/...`, `service/livedebugging`, `web/api` pass, the new ones also with `-race`.
Run: `62-check/fetch.py`, then `measure.py rates|trace|slow`, from a temporary folder with `59-spike/ha.py`; the binaries
(`alloy-base.exe` with patches 1-3, `alloy-t.exe` with 4) are one folder up.

Real `journal` pipeline, recorded lines of 31 sources:
- 2000 lines: no gap in any entry, 1875 reached the last stage and 125 were joined; all 1875 rebuilt final lines are
  equal to `[OUT]`.
- A step watcher gets 69 messages and 5 KiB per line.
- `[OUT]` counts are equal in all variants at 50 and 300 lines/s.

| CPU, % of a core | 50 lines/s | 300 lines/s |
|---|---|---|
| patches 1-3, not watched | 2.0 | 5.9 |
| patch 4, not watched | 0.6 | 4.8 |
| patches 1-3, stock watcher | 0.8 | 6.5 |
| patch 4, stock watcher | 1.9 | 5.0 |
| patch 4, step watcher | 5.7 | 25.3 |
| patch 4, both watchers | 5.9 | 29.5 |

- Without a step watcher the differences are noise. With one it costs more than the prototype did (1.8 and 15.9): time and
  metadata were added and the messages are JSON.
- A reader of about 40 KiB/s got `lost` markers (52,428 messages of 1000 lines); single pushes of 200, 1000 and 5000 lines
  with a fast reader lost none.
- Memory: 143-171 MiB, up to about 25 MiB more with a step watcher.
- A measurement trap: `journal` holds blocks for `max_wait_time = "3s"`; reading the stream only 4 s after the last push
  missed up to 20 of 957 entries, also with patches 1-3 only.

Not checked: arm64, Linux, the HA host, the CI run (nothing is pushed), the stream through ingress, a reload while traced.
