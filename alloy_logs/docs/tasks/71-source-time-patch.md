# 71 — Alloy patch 5: nanoseconds in the source messages

**Goal:** the live debugging of `loki.source.journal`, `.syslog` and `.api` gives the exact timestamp the entry is
forwarded with, so it can be joined with its steps (`70-debug-path.md`, "Patch 5").

## Scope
- `alloy-patches/0005-loki-source-debug-timestamp.patch` on top of patches 1-4: `RFC3339Nano` in the three messages;
  journal takes the time once for the message and the entry; `api` decides the forwarded time before publishing (a dropped
  entry: the client's); the raw route publishes and forwards the same `time.Now()`.
- `release.env`: `PATCH_LEVEL=3`. The patch count and level where the repository names them (tests, `DOCS.md`).
- After the user approves the push: the workflow builds the release from `main`.

## Constraints
- No other change of the message format (`web/src/model/capture.ts` reads it). `Dockerfile` stays at level 2 until 76.
- `ARCHITECTURE.md` "Patched Alloy".

## Verification
The patches apply to a clone of tag `v1.23.0`; `go test` of `loki/source/api` and `loki/source/syslog` there, with tests
that the message time equals the time of the forwarded entry; a Windows build for tasks 72-75.
`python tests/test_addon.py`. Journal tests (`TestTailer*`) and the arm64 build run in CI only.

## Results (2026-12-27)
- `0005-loki-source-debug-timestamp.patch`, `PATCH_LEVEL=3`; the five patches apply to a clean `v1.23.0`.
- Passed on Windows: `go test` of `loki/source/api` and `loki/source/syslog/...`, the Windows build
  (`v1.23.0+alloylogs.3`), `test_addon.py`, `npm test`.
- Pushed to `main`; the workflow succeeded, with the journal tests and the arm64 build, and published
  `alloy-v1.23.0-patch3` on 2026-12-27.
- `TestTailer*` passed on a throwaway copy of the journal package with the build tags removed and a stub for
  `sdjournal`. The real build of the package, with cgo, and arm64 are not checked: CI does both.
- Beyond the spec: the workflow now also runs the tests of `loki/source/syslog`.

## Definition of Done
- [x] Patch and tests; release `alloy-v1.23.0-patch3` published.
- [x] `00-index.md` and `HANDOFF.md` updated.
