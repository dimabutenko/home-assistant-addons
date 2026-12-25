# 26 — Dry run of relabel rules

**Goal:** on the page of a relabel component the user enters labels and sees the labels after each rule, or the rule that drops
the target, also for rules that are not saved.

## Scope
- Backend (`backend/`): a runner that builds a config from the given component text, starts a temporary Alloy, reads the result
  and stops it. One endpoint under `/api/`. Tasks 27 and 28 reuse the runner.
- Config: one `discovery.relabel` per prefix (rules 1..N) with the entered labels as its target, `__*` labels too; the result is
  `exports.output` of the component API. No log line is needed.
- Memory and process guard: one run at a time; a time limit that kills the process; `GOMEMLIMIT`; a raised `oom_score_adj` on
  Linux; the run is refused when `MemAvailable` of `/proc/meminfo` is below the threshold. The response carries the peak RSS of
  the temporary Alloy and the duration.
- UI (`ui/src/`): a panel on the rules page. The names of `source_labels` are offered as inputs, more labels can be added. Each
  rule tile shows the labels after it, what it changed, or that the target is dropped. Labels starting with `__` are marked as
  removed after the last rule. Peak memory and duration are shown.
- Out: stages (27, 28), taking input from live data.

## Constraints
- The live Alloy is not touched: no change to its config, no reload, no write under the config folder.
- The config of the temporary Alloy is built only from `rule` blocks parsed by `github.com/grafana/alloy/syntax`. A request
  cannot add any other block. A reference to another component is refused with a message.
- The temporary Alloy listens on 127.0.0.1 on its own ports, keeps its storage in a new folder under `/tmp` and leaves nothing
  behind.
- Relative URLs only; CSP `default-src 'self'`. No new dependency.

## Verification
`go vet ./... && go test ./...` (tests: built config, refused input, time limit, memory refusal; a run against the local Alloy
1.23.0 when it is installed), `npm test && npm run build`, `python tests/test_addon.py`; in the browser behind the CSP against
a local Alloy, saved and unsaved rules. Cannot run here: Linux (`oom_score_adj`, `/proc/meminfo`), the Docker image, HA.

## Definition of Done
- [ ] Checks green; version and CHANGELOG updated; DOCS describe the dry run and its memory use.
- [ ] Committed; `00-index.md` and `HANDOFF.md` updated.
- [ ] The user has run it on HA; peak memory and duration from HA are written to `HANDOFF.md`.
