# 70 — Debugger: the relabel rules and the path of a line

**Goal:** on the debugger page of a `loki.process` a line is followed from its source: what the source read, what every
relabel rule did to it, and then the stages as now. A line which a rule drops before the processor is in the list too.

**Status of this spec:** approved by the user on 2026-12-27 without changes. Implemented by tasks 71-76.

Decided before (user, 2026-12-27): variant A, the rules are replayed in the backend; variant 2 of the join, patch 5 with
nanosecond timestamps in the source messages.

## What Alloy 1.23.0 does (read in its source, not run)
- `loki.source.journal`, `.syslog` and `.api` publish the input of their `relabel_rules` (`Original`) and the result
  (`Mapped`, or `Dropped` for journal and push). Only the timestamp is cut to whole seconds.
- The sources and `loki.relabel` run `ProcessBuilder` of Prometheus 0.316.0, not the copy in Alloy's `common/relabel`.
- `loki.source.syslog` ignores the result of the rules: an entry which they `drop` or do not `keep` is forwarded, with the
  labels as they are at the rule which stopped.
- The raw push route of `loki.source.api` applies no rules.
- A source forwards without the `__` labels; `loki.relabel` keeps them. Neither changes the line or the timestamp.
- A source debug stream drops messages without saying so when its reader is too slow (buffer of 1000).

## Scope

### Path
- The path of a component is every chain `source -> loki.relabel* -> loki.process` which ends in it, read from
  `forward_to` in the files Alloy runs. Sources with a path: the three above.
- Any other component between them (`loki.secretfilter`, another `loki.process`) or any other source (`loki.source.file`,
  `.docker`) ends the path: the page names it, and lines from there keep beginning at `Input`.

### Recorder
- Besides the step stream it reads the debug stream of every source of the path, opened before the step stream and closed
  with it. A source whose stream cannot be opened is named in the state; the recording goes on.
- For each source message it replays the rules of the source, then of every `loki.relabel` of the chain, and keeps the
  result. A line which a rule drops is an entry without steps.
- **Join** with the steps: the same instant (nanoseconds) and the same line; of several such, the one whose labels equal the
  replayed ones, then the oldest. The source message may come before or after the steps.
- **Check of the replay:** the result of the source rules is compared with `Mapped` (without `__tenant_id__`), the end of
  the chain with the labels at the input of the steps. A difference is shown on the line, never hidden.
- A push message whose `Mapped` equals `Original` while the replay differs is shown as "the source applied no rules".
- Ring: **16 MiB** instead of 8, source and step messages together (estimate, not measured: journal messages carry all
  `__journal_*` fields, about as much again as the steps of a line).
- The recording ends with `reloaded` also when the text of any component on the path changes, checked at every state
  request.

### Replay (`backend/relabel.go`)
- A port of `relabel` of Prometheus 0.316.0 (legacy label names, regex anchored as `^(?s:...)$`), Apache-2.0 notice kept.
- The rules are decoded from the `rule` blocks with the evaluator of the `syntax` module already used. A rule which needs a
  value of another component cannot be replayed: the path says so from that rule on; the join then uses time and line only.

### Patch 5
The three source messages give the timestamp as `RFC3339Nano`, and it is the one the entry is forwarded with: `api` now
publishes the client's one even when it forwards its own, and its raw route a second `time.Now()`.

### Page
- Before `Input`: `Source` (the labels it read), then one group per rules component with its rules as steps, in the order
  of the chain. Step, Back, First and Next change walk them like stages.
- View B shows them on top of the tree, view A as cards before `Input`. A rule shows its text, the labels before and after
  and the changed ones.
- List: a line ends also as `dropped by <component> rule <n>`, or `not arrived` (seen at the source, no drop by a rule, no
  steps after `settleMs`). A line with steps but no source message begins at `Input`, marked `source not seen`.
- Syslog: a rule which drops is marked "the syslog source ignores this".
- A rule is opened in the editor of its component.

## Not in this version
- A breakpoint on a rule (the breakpoint stays on stages).
- Following through a component which changes the line, or into a second `loki.process`.
- A path without a `loki.process` (rules of a source which goes straight to `loki.write`).
- A trace id in `loki.Entry`; lost counts of the source streams.

## Constraints
- As spec 64: memory only, no line or label in a log or error text, CSP, no new dependency, `nginx.conf` unchanged.
- A source stream is open only between Record and Stop.
- Real lines never get into the repository, a test or a log.

## Tasks (one per session)
| Task | Content |
|---|---|
| 71 | Alloy patch 5 and the release `alloy-v1.23.0-patch3` |
| 72 | Replay of the rules in Go, checked against a real Alloy |
| 73 | Recorder: path, source streams, join |
| 74 | Page: model and view B |
| 75 | Page: view A |
| 76 | Release 0.33.0 |

## Risks
- A lost source message leaves `source not seen`; how often on HA is unknown until task 76.
- CPU and memory of the source streams on HA are not measured; the journal carries every line of the host.
- `loki.source.journal` does not run on Windows: its messages are tested as texts, the join on HA only.

## Definition of Done
- [x] Spec approved by the user.
- [x] `ARCHITECTURE.md` "Debugger" updated at approval (the path, patch 5, the ring).
- [x] 0.33.0 runs on HA and the HA checks are written down.
