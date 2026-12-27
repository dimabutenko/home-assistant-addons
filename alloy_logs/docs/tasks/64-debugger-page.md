# 64 — Debugger page: record real lines and walk them stage by stage

**Goal:** a page where the user records lines of one `loki.process` on a button, picks one or several of them and walks
them forward and back through the stages, seeing what went in and out of every step.

**Status of this spec:** approved by the user without changes, 2026-12-27. Implemented by tasks 65-69.

Decided before (user, 2026-12-27): a separate page, one page switching between mockups A (flow) and B (stepper), history,
one or several lines, recording on a button. Mockups: https://claude.ai/artifact/3zA39PD2vj63YEFV8Yf7wj.

## Scope

### Page
- Route `#/debug/<loki.process id>`, opened from the pipeline page and from the stage page of the component. One
  component at a time; a selector switches between the `loki.process` components.
- Toolbar: **Record / Stop**, **Flow | Stepper** (A | B), step controls, the breakpoint, **Clear**.
- Line list (both views), newest first: time, the line (cut), how it ended (`out`, `dropped at <stage>`, `joined into
  <line>`, `running`, `incomplete`). Checkboxes: one or several selected lines, one of them current. A text filter.
  New lines appear while recording; the selection does not move by itself.
- **History** is this list: the recorded lines stay after Stop, and after the browser is closed, until Clear, a new
  recording or an add-on restart.
- Step controls: First, Back, Step, Next change, Next breakpoint. Keys: arrows, Home.
- Both views share the selection and the current step, so switching keeps the place.

### View B, stepper
- Left: the stage tree of the component. Each stage: passed, changed, entered, skipped, dropped, not reached. A `match`
  which the line skipped stays closed.
- Middle: the stage (type, comment, its text, "Open in editor" to the stage page), IN and OUT of the line with the
  difference marked, then a before/after table of labels, extracted values, structured metadata and time (changed rows
  marked).
- Several lines selected: one IN/OUT block per line at the current stage; the tree shows counts.

### View A, flow
- The stages as cards in a chain (`@foblex/flow`, the look of the pipeline page): `Input`, the top-level stages, `Output`
  with the receivers. A `match` opens to its inner stages.
- Current stage outlined, the path of the current line highlighted, a card says what happened ("2 labels added"); with
  several lines: how many passed, changed, were dropped.
- Below: "Came in" and "Went out of this step", as in the mockup.

### Breakpoint
- One condition: a stage, plus either "the line reaching it matches <RE2>" or "the line is dropped here"; without the
  second part, "a line reaches it".
- The first recorded line which meets it is marked, selected and opened at that stage, and the list stops following.
  Recording goes on, the log flow is never paused. "Arm again" waits for the next one.

### Recorder (backend)
- Reads `GET http://127.0.0.1:12346/api/v0/web/debug/<id>?steps=1` itself; the page polls the backend. The stream is open
  only between Record and Stop.
- Memory only: a ring of 8 MiB of messages, the oldest whole entries leave first (about 1600 lines of the real `journal`
  pipeline, estimate from task 62). Nothing is written to disk or to the log.
- One recording at a time. It stops by itself after 30 minutes, when `gen` changes (the stages were reloaded), and when
  the stream ends; the page says why.
- At Record it keeps a copy of the component's stages as parsed from the file, so old lines are shown against the
  configuration that produced them. With `stale` (files newer than the running Alloy) Record is refused.
- With `live_debugging: false` Record says that the option is off.

| Request (under `pipeline/api/`) | Does |
|---|---|
| `POST debug/recording` `{component, breakpoint?}` | Starts; forgets the previous lines |
| `DELETE debug/recording` | Stops; keeps the lines |
| `PUT debug/breakpoint` | Sets, clears or arms again |
| `GET debug/recording?after=<seq>` | State, the stage copy, breakpoint hit, summaries of new or changed entries, evicted ids |
| `GET debug/lines/<id>` | The step messages of one entry |
| `DELETE debug/lines` | Forgets all |

### Reading the messages (page, `web/src/model/`, tested with `node --test`)
- The state after a step is the previous state with the changed fields of the message.
- A stage number is the position in the file (`31.2`: second stage inside the 31st). A `match` with no inner message
  before its own: the line skipped it.
- **Dropped** is not reported by Alloy. An entry with no `into`, short of the last top-level stage and silent for the
  largest `max_wait_time` of the chain plus 2 s, was dropped: at the stage after the last reported one; if that is a
  `match` with inner stages, at its first inner stage (again for a nested `match`).
- A gap in `n` or a `lost` message marks the open entries `incomplete`; they are never called dropped.

## Not in the first version
- **Pasted lines and older lines from the journal.** They need a replay in a temporary Alloy with the whole pipeline,
  which is not tried (task 61). A spike and a spec of its own; the mockup buttons "Paste" and "Search history" are absent
  until then.
- **Sources and relabel rules** (the first cards of mockup A): the step stream begins at the input of `loki.process`, and
  an entry cannot be traced back to a source. `Input` shows its labels after relabel.
- Following a line into a second `loki.process`; editing stages on this page; keeping recordings on disk; the old dry run
  endpoints (unused, not removed).

## Constraints
- CSP `default-src 'self'` plus the style nonce; relative URLs; Angular Material; light and dark follow the system (the
  dark mockup B is not a second theme). Usable on a phone: the panes of B stack.
- Alloy, the patches and `nginx.conf` do not change. No new dependency.
- Real lines never get into the repository, a test or a log.

## Tasks (each gets its own file, one per session)
| Task | Content |
|---|---|
| 65 | Recorder in the backend, with tests against a fake stream |
| 66 | Model of the messages, the page with the line list and view B |
| 67 | View A |
| 68 | Breakpoint |
| 69 | Release 0.32.0 |

## Verification
- Go: framing, eviction, a `gen` change, `lost`, the limits, closing the stream on Stop, no line in the log.
- `npm test`: folding, skipped `match`, drop at top level, inside and nested, `into`, `incomplete`.
- Windows, patched Alloy, made-up lines, behind the CSP: record, step in both views, several lines, breakpoint; no CSP
  violation. A reload while recording (not checked so far).
- HA, after the release, read-only except for Record and Stop, which the user presses: losses, Alloy and add-on CPU and
  memory while recording.
- Not covered until then: arm64, the HA host under load.

## Definition of Done
- [x] Spec approved by the user.
- [x] Task files 65-69 written, `ARCHITECTURE.md` has a "Debugger" section.
- [x] 0.32.0 runs on HA and the HA checks are written down.
