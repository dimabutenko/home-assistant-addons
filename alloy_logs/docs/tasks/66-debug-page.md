# 66 — Debugger: the model of the step messages and the page with view B

**Goal:** a page which records the lines of one `loki.process` with the recorder of task 65 and walks them stage by stage
(`64-debugger-page.md`, "Page", "View B", "Reading the messages").

## Scope

### Backend
The state gets `ended`: the time the last recording ended (ms, the clock of `now`), 0 while running and before any.
Without it an entry which was still held at Stop would later be called dropped.

### Model (`web/src/model/debug.ts`, `debug.test.ts`, no Angular)
- Types of the state, the entries and the step messages of `debug.go`.
- The stages as rows numbered by their position (`31`, `31.2`), `0` the input.
- Ending of an entry: `out` (last is the last top-level stage), `joined` (`into`), `incomplete` (gap or `lost`; or the
  recording ended less than `settleMs` after its last message), `running` (silent for less than `settleMs`), `dropped`
  with the stage (the one after the last reported; the first inner stage of a `match` which has some).
- Per line and stage: the state before and after (fold of the messages; a `match` covers its inner messages), and a
  status: `input`, `passed`, `changed`, `entered`, `skipped`, `dropped`, `joined`, `not reached`. A `match` with inner
  stages and no inner message was skipped, and so were its inner stages.
- The difference of two lines (common beginning and end) and the before/after table of labels, extracted values,
  structured metadata and time.

### Page (`#/debug/<loki.process id>`)
- `web/src/debug.ts` (page), `debug-data.ts` (polling and requests). The layout of mockup B: stage tree left, the stage in
  the middle, the line list right; under 700 px one below the other (list first).
- Opened by `Debugger` in the top bar (first `loki.process`) and on the stage page of a component. A selector switches the
  component.
- Toolbar: component, **Record / Stop**, First, Back, Step, Next change, **Clear**, the state of the recording (running,
  number of lines, lost messages, why it ended). Keys: Left, Right, Home (not while typing).
- Line list: newest first, virtual scroll, time, cut line, how it ended, checkbox; text filter. A click makes a line
  current (and the only selected one if it was not selected); checkboxes select several, at most 50. Rows added on top do
  not move a list which is scrolled down.
- Tree: status of the current line per stage; with several selected the counts. A `match` is open when a selected line
  entered it, or by its arrow. Step goes over the visible rows.
- Stage: type, comment, its text, **Open in editor** (`#/process/<id>/<position>` opens that stage of the stage page),
  then per selected line IN and OUT with the difference marked; the table is of the current line.
- The page polls every second while recording, else every 5 s, only while visible. Before the first recording the tree
  shows the stages of the files. Lines of another component are not listed: a note links to them.

Not here: view A and its switch (task 67), the breakpoint (task 68).

## Constraints
CSP and relative URLs as before; no new dependency; light and dark by the system; no release. Real lines never get into
the repository, a test or a log. Alloy, the patches and `nginx.conf` do not change.

## Verification
- `go vet ./... && go test ./...`; `npm test && npm run build`; `python tests/test_addon.py`.
- `66-check/run.sh`: Windows, the patched Alloy (built from `alloy-patches/`), made-up lines, the page behind the CSP of
  `nginx.conf` in headless Edge: record, the endings, step, several lines, a reload while recording, Stop, Clear; light,
  dark and phone width; no CSP violation, no console error.
Not covered: HA, arm64, touch.

## Definition of Done
- [ ] Code and tests as above, green; the check passes.
- [ ] `00-index.md`, `ARCHITECTURE.md`, `HANDOFF.md` updated.
