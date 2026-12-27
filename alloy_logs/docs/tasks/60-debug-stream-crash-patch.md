# 60 — Alloy patch 3: no crash when a debug stream is closed

**Goal:** closing a live debugging or graph stream under load no longer kills Alloy; the fix is ready to be offered
upstream.

## Scope
- `alloy-patches/0003`: the handlers of `internal/web/api` no longer close their data channel; a test for both.
- `PATCH_LEVEL` 2, CI tests `internal/web/api`. The `Dockerfile` follows after the release (a later task).
- A branch against upstream `main` in a clone outside the repository, with the factual parts of the PR text.

## Constraints
- No push, no pull request, no issue. Sections marked `HUMAN ONLY` and the checklist belong to the user
  (upstream `AGENTS.md`); their commits must be signed.

## Verification
The new test fails without the fix; `59-spike/crash.py` with a stock and a patched Alloy on Windows.

## Definition of Done
- [x] Patch applies with 0001 and 0002 on the pinned tag; tests pass.
- [x] Stock crashed in 2 of 3 runs (180 and 294 closes), patched survived 6 of 6 runs of 500 closes.
- [x] Release `alloy-v1.23.0-patch2` (2026-12-27, run 52058364462).
