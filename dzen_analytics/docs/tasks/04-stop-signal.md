# 04 Clean stop (release 1.48.0.3)

**Goal:** the add-on stops on Home Assistant's request instead of being killed (exit code 137 in the Supervisor log).

**Cause:** the nginx base image sets `STOPSIGNAL SIGQUIT`. `run.sh` is PID 1 (`init: false`) and traps only TERM and
INT, so the signal is ignored.

**Added to the release:** the Reload button of the outdated-data notice opens the start page of the panel, a
workaround for "404: Not Found" in the iOS app (cause unknown).

## Scope
`run.sh`, `web/serverStorage.ts`, `tests/e2e.mjs`, `config.yaml`, `CHANGELOG.md`, `ARCHITECTURE.md`.

## Constraints
No change to the server or the data.

## Verification
`run.sh` with stand-in `python3` and `nginx` exits 0 on QUIT, TERM and INT and leaves no child. Server unit tests; upstream build and
`tests/e2e.mjs` (Reload lands on the start page). On the iPhone: Reload shows the panel.
On Home Assistant: a restart of 1.48.0.3 leaves no exit code 137 in the Supervisor log.

## Definition of Done
Verified on Home Assistant.
