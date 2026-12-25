# 24 — Forms for `stage.metrics` and `stage.truncate`

**Goal:** the last two stages, which hold repeated nested blocks, are edited in a form.

## Scope
- `metric.counter`, `metric.gauge`, `metric.histogram` and the `rule` of `truncate`: add, edit, remove, in a saved and a new stage.
- A field for a list of numbers (`buckets`).

## Constraints
The nested blocks of the component forms (`slots`) are used; no second mechanism.

## Verification
As task 23, plus `go vet`, `go test`; add and remove a nested block in the browser and load the result.

## Definition of Done
Checks green, committed (0.18.0); the user has seen it.
