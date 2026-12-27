# 63 — Release 0.31.1: Alloy at patch level 2

**Goal:** the add-on runs the Alloy build with patches 3 (no crash when a debug stream is closed) and 4 (per-stage live
debugging). Needs the release `alloy-v1.23.0-patch2`.

## Scope
- `Dockerfile`: `ALLOY_PATCH_LEVEL=2`, `ALLOY_SHA256` of the release asset `alloy-linux-arm64`.
- `config.yaml`: version 0.31.1 (a fix for the user; nothing in the add-on uses `?steps=1` yet).
- `CHANGELOG.md`: `## 0.31.1`: opening and closing **Live debugging** or the graph stream under load no longer restarts
  Alloy; the build is `v1.23.0+alloylogs.2`.
- `DOCS.md`, "Live debugging": the number of patches (says two) and one sentence on the crash fix.

## Constraints
- `.claude/rules/addon-manifest.md`. No change of the patches, `release.env`, the page or the backend.
- No push without the user's approval.

## Verification
- The downloaded release asset matches the digest GitHub reports; that value goes into the `Dockerfile`.
- `addon-check`; `python tests/test_addon.py`.
- Not run on the PC: the image build and the arm64 binary.
- After the push and the update by the user, read-only on HA, no log lines copied anywhere:
  - add-on 0.31.1 started, no errors in its log, components healthy, `alloy_build_info` says `v1.23.0+alloylogs.2`;
  - a few seconds of `GET /api/v0/web/debug/loki.process.journal?steps=1` through ingress: only step messages, `n` without
    gaps, stages present; the stream without the parameter has no steps;
  - after both streams are closed Alloy has not restarted (`process_start_time_seconds` unchanged).

## Definition of Done
Checks pass, version commit made, the push asked for; after the update the HA checks written here; `00-index.md` and
`HANDOFF.md` updated.
