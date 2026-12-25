# 25 — Dropped lines on the stage tiles

**Goal:** the page of a `loki.process` shows how many lines its stages have dropped.

## Scope
- Tiles of `drop`, `match` with `drop`, `sampling` and `limit` with `drop = true`: the count of their reason.
- A list of all reasons of the component on the stage page.
- A reason that several stages of the component use is marked as shared.

## Constraints
Only `loki_process_dropped_lines_total` of `GET /metrics`; the files are not changed. Alloy has no other count per stage.

## Verification
`npm test`, `npm run build`, `tests/test_addon.py`; in the browser against a local Alloy that drops lines.

## Definition of Done
Checks green, committed (0.19.0); the user has seen it.
