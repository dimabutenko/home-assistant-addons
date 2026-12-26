# 04 Clean stop (release 1.48.0.3)

**Goal:** the add-on stops on Home Assistant's request instead of being killed (exit code 137 in the Supervisor log).

**Cause:** the nginx base image sets `STOPSIGNAL SIGQUIT`. `run.sh` is PID 1 (`init: false`) and traps only TERM and
INT, so the signal is ignored.

## Scope
`run.sh`, `config.yaml`, `CHANGELOG.md`.

## Constraints
No change to the server, the web client or the data.

## Verification
`run.sh` with stand-in `python3` and `nginx` exits 0 on QUIT, TERM and INT and leaves no child. Server unit tests.
On Home Assistant: a restart of 1.48.0.3 leaves no exit code 137 in the Supervisor log.

## Definition of Done
Verified on Home Assistant.
