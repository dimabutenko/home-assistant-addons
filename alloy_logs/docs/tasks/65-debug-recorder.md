# 65 — Debugger: the recorder in the backend

**Goal:** alloy-graph records the step messages of one `loki.process` on request and serves them to the debugger page of
task 66 (`64-debugger-page.md`, "Recorder").

## Scope
`backend/debug.go`, its routes and the flag `-alloy-url` (default `http://127.0.0.1:12346`) in `main.go`, tests in
`backend/debug_test.go`.

### Requests (under `/api/`)
| Request | Does | Answer |
|---|---|---|
| `POST debug/recording` `{component}` | Starts; forgets the previous lines | state |
| `DELETE debug/recording` | Stops; keeps the lines | state |
| `GET debug/recording?after=<seq>` | | state, entries changed after `seq`; the stages with `after=0` |
| `GET debug/lines/<id>` | | `{id, messages}`: the step messages as Alloy sent them; 404 once evicted |
| `DELETE debug/lines` | Forgets all lines; a running recording goes on | state |

State: `{recording, component, running, reason, error, seq, oldest, lost, settleMs, now, stages, entries}`.

- `recording`: changes with every Record; the page then forgets what it has and asks with `after=0`.
- `reason`, why it ended: empty (running or stopped by the user), `timeout`, `reloaded`, `ended` (the stream ended),
  `format` (not a step stream), `tooLong` (a message above the ring size); `error` is the text for `ended`.
- `oldest`: entries with a smaller `id` are gone (evicted or cleared). It replaces the list of evicted ids of spec 64,
  which would grow without a bound.
- `settleMs`: the largest `max_wait_time` of the chain plus 2 s; after this silence an unfinished entry was dropped.
- `entries[]`: `{id, time, line, last, into, incomplete, steps, at}`. `id` counts up in the order of arrival and is never
  reused; `line` is the input line cut to 300 characters; `last` the stage of the last message; `into` the `id` of the
  entry it was joined into (0: not recorded), absent when not joined; `at` the time of the last change, ms, in the same
  clock as `now`.

### Behaviour
- Record is refused: not JSON (400), no such `loki.process` (404), files newer than the running copy (409), a recording is
  running (409), Alloy refuses the stream (502; its text, and for a disabled live debugging the name of the option).
- A refused Record keeps the lines of the previous one.
- An entry begins with its message `n` = 0. Messages of an unknown entry (evicted, cleared, begun unrecorded) are ignored.
- A gap in `n` marks the entry `incomplete`. `lost` adds to the counter and marks every entry which has not left the
  component and was not joined.
- An entry into which another one is joined counts as changed, so a held `multiline` block is not taken for dropped.
- Ring: 8 MiB of message bytes; whole entries leave, the oldest first.
- `reloaded`: another `gen`, or, at the first message, a component whose text in the running copy is not the recorded one.
- Stop, the time limit and every other end close the stream to Alloy before the answer.

## Constraints
- Memory only. No line, label or message content in the log or in an error text of the add-on.
- The stream is read from the live Alloy only while recording. `nginx.conf`, Alloy and the patches do not change.
- No new dependency. No release, no version change.
- Not here: the breakpoint (task 68), the page and the model (task 66).

## Verification
`go vet ./... && go test ./...` against a fake Alloy: framing across chunks and with `|;|` in a line, eviction, `gen`
change, reload before the first message, `lost` and gaps, `into`, the time and size limits, the refusals, the stream
closed on Stop, no line in the log. `python tests/test_addon.py`.
Not covered: a real patched Alloy (there is no built one on the PC; first run in task 66), HA.

## Definition of Done
- [x] Code and tests as above, green.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Result (2026-12-27)
Built as specified. Windows: `go vet`, `go test ./...`, the recorder tests also with `-race`, `tests/test_addon.py`:
passed. Not run against a real patched Alloy, not on HA. `web/` is unchanged and was not tested.
