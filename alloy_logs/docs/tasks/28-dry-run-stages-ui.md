# 28 — Dry run of stages: UI

**Goal:** on the page of a `loki.process` the user enters a log line and labels and sees what each stage does with it, also
before the changes are saved.

## Scope
- A **Dry run** button on the stage page; a panel with the line, the labels, **Run**, the peak memory and the duration.
- The pending text of the component is sent, not only the saved one.
- Each tile, also inside `stage.match`: changed, unchanged, dropped here, not reached, not checkable.
- A click on a tile shows before and after: line, labels, structured metadata, timestamp, extracted values.
- A result is marked outdated after a change of the stages or of the input.
- Out: several lines in one run, taking lines from the live pipeline.

## Constraints
- Uses the endpoint of task 27; comparison logic lives in `ui/src/model/` without React.
- Relative URLs only; CSP `default-src 'self'`. No new dependency.

## Verification
`npm test && npm run build`, `python tests/test_addon.py`; in the browser behind the CSP against a local Alloy 1.23.0: saved and
pending stages, a dropped line, `match`, a refused run, 420 px wide. Cannot run here: nginx, the Docker image, HA.

## Definition of Done
- [x] Checks green; version, CHANGELOG and DOCS updated.
- [x] Committed; `00-index.md` and `HANDOFF.md` updated.
- [ ] The user has run it on HA.
