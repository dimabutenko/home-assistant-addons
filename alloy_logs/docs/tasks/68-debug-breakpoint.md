# 68 — Debugger: the breakpoint

**Goal:** one condition on a stage of the recorded `loki.process`. The first line which meets it is selected and opened
at that stage, and every recorded line which meets it is marked (`64-debugger-page.md`, "Breakpoint"). The log flow is
never paused.

**Status of this spec:** approved by the user as is, 2026-12-27.

## Scope

### Condition
A stage (`0`, the input, or a position like `31.2`) and one of:

| `when` | A line meets it when |
|---|---|
| `reaches` | it comes to the stage |
| `matches` | it comes to the stage and its text there matches the RE2 `expression` (unanchored, the whole line, not the cut one) |
| `dropped` | it is dropped at the stage; on a `match` with inner stages, anywhere inside it. Not offered for the input |

When a line is known to have come to a stage (Alloy reports a stage only after it has run):
- the stage after another one of the same chain: with the message of that one (also a `match`, before its selector);
- the input, and the first stage inside a `match`: with its own first message (for a `match`, one from inside it too).

So a line which the first inner stage drops never "reaches" it, only meets `dropped`, after the silence of `settleMs`.
An `incomplete` line never meets a condition. A line joined into another is not dropped.

### Marked and hit
- **Marked:** every recorded line which meets the condition, also those recorded before it was set. So a breakpoint set
  after Stop searches the recorded lines.
- **Hit:** the first line, of those which begin after the breakpoint was set or armed, for which the condition becomes
  known. After it the breakpoint is disarmed. A new one or **Arm again** waits for the next.
- The line of the hit stays readable after it leaves the 8 MiB ring (a busy pipeline fills it in about two minutes), until
  Arm again, a change of the breakpoint, Clear or a new Record.

### Backend (`backend/debug.go`)
- `POST debug/recording` takes `breakpoint?`: `{stage, when, expression?}`; it is armed from the first line.
- `PUT debug/breakpoint` `{breakpoint}`: sets, replaces or (with `null`) removes; the same one again arms it. It needs a
  recording, running or not (409 without one). Answer: the state.
- Refused with 400: a stage which the recorded copy does not have, `dropped` at the input, an empty or invalid expression,
  one over 1000 characters. A refused Record keeps the earlier lines, as now.
- State gets `breakpoint: {stage, when, expression, armed, hit: {id, stage}}` (absent without one, `hit` absent before
  one). Entries get `bp: true` when marked. A change of a mark raises `seq`, not `at`.
- Each entry keeps the current text of its line, to test `matches`. `dropped` repeats the rule of `nextStage` and `ending`
  of `web/src/model/debug.ts` in Go. It is evaluated at each message (before eviction), at each state request and at the
  end of the recording; no timer.
- The expression is not written to the log: it may hold text of real lines.

### Page
- **Breakpoint** button in the toolbar, both views; its panel: stage (select with number and title, preset to the current
  one), condition, expression, **Set**, **Remove**, **Arm again**. The button says `armed`, `hit` or nothing.
- Before a recording the panel works on the stages of the files, and Record sends the choice. A refusal shows as now.
- The breakpoint is kept in the memory of the page and of the backend, not in `localStorage`. A page which is opened
  later shows the one of the backend. Another component starts without one.
- The stage with the breakpoint says so in words: its card (Flow) and its tree row (Stepper). Marked lines say so in the
  list.
- **On a hit** (also one found when the page is opened): the text filter is cleared, the line becomes the only selected
  and current one, the stage current, the `match` stages around it open, and the list scrolls to the line and stays on it
  while newer ones arrive. Recording goes on. Each hit moves the page once.
- **Next breakpoint** (step controls): the next newer marked line becomes current, at the breakpoint stage. Disabled at
  the newest one. Spec 64 does not say what this control does; this is the proposal.

## Constraints
- One breakpoint. Alloy, the patches and `nginx.conf` do not change. No new dependency. No release, no version change.
- Memory only; no line, label or expression in the log or in an error text of the add-on (a regexp error of the request
  is answered to the page only).
- CSP and relative URLs as before; light and dark by the system; usable on a phone.
- Real lines never get into the repository, a test or a log.
- Not here: several breakpoints, conditions on labels or extracted values, notifications.

## Verification
- `go vet ./... && go test ./...`: the three conditions; top level, inside and nested `match`; the first inner stage;
  `dropped` on a frame, not before `settleMs`, not for a line held at Stop or incomplete; marks of earlier lines, and
  their removal; hit only after arming; the hit line after eviction; the refusals; nothing of the expression in the log.
- `npm test && npm run build`: the choice of the next marked line, the state after a hit.
- `python tests/test_addon.py`.
- `docs/tasks/68-check/run.sh` (as `67-check`): Windows, the patched Alloy, made-up lines, behind the CSP in headless
  Edge: each condition, set before Record and after Stop, a hit in both views, Arm again, Next breakpoint, 390 px; no CSP
  violation, no console error but the favicon 404. The output of `check.mjs` is read: `run.sh` exits 0 even when it fails.
- Not covered: HA, arm64, touch, a real phone.

## Definition of Done
- [x] Code and tests as above, green; the check passes.
- [x] `ARCHITECTURE.md` "Debugger" says where and when the breakpoint is evaluated.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Result (2026-12-27)
Built as specified; the logic is in `backend/breakpoint.go`. Passed on Windows: `go vet`, `go test`, `npm test`,
`npm run build`, `tests/test_addon.py`, `68-check/run.sh` (no CSP violation; the console has the favicon 404 and the 400 of
the bad expression which the script sends). Not run again: `66-check`, `67-check`. Not checked: HA, arm64, touch, a real
phone. One detail on top of the spec: the button says `armed` only while the recording runs.
