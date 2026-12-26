# Handoff

## Status
1.48.0.3 (clean stop and the Reload button, task 04, `IN_PROGRESS`): committed, not pushed. Checked with `run.sh` and stand-in processes in
Git's `sh` (not BusyBox): the old script ignores SIGQUIT, the new one exits at once. Verify on Home Assistant: a
restart of 1.48.0.3 leaves no exit code 137 (the update from 1.48.0.2 still will).
The Reload button now opens the start page: upstream build, `tsc -b` and `tests/e2e.mjs` passed; not tried on the
iPhone. The reload on becoming visible is still `location.reload()`.

1.48.0.2 (personal settings per Home Assistant user, task 03): pushed to `main` (`3140f35`), image built and
published by CI. Installed on 2026-12-26.

Task 03 is `DONE`: both users are recognized on Home Assistant (add-on log, 2026-12-26), so the identity headers
work through ingress.

## Verified (1.48.0.2, locally)
- `tests/test_server.py` (12 tests).
- `tests/e2e.mjs` with two users on a fresh upstream 1.48.0 with `web/apply.sh`: separate answer and theme, personal
  writes leave the other page usable, calibration recalculated, a shared write still makes a page stale.
- Upstream build and `tsc -b`; upstream tests: 3346 pass, 3 `backupCoverage` tests fail (Windows path, as before).
- Header names and that the Supervisor drops the browser's copies: `supervisor/api/ingress.py` (main branch).

## Not verified
- On Home Assistant: that each user's own settings are kept apart (tested locally only).
- The upload of browser data by a user with a header (first start on an empty storage).
- Backup restore and "delete local data" were not run in the browser; personal `del`/`drop` are unit tested.
- Cleared browser data with the real data; a conflict between two real devices.
- Home Assistant ingress: request size and compression through its proxy, sending changes to Zenmoney.
- Sending changes to a real Zenmoney account.

## Decisions
- New dependency in 1.48.0.1: `python3` from the Alpine repository of the nginx image. None in 1.48.0.2.
- One revision for the whole storage instead of merging changes (see ARCHITECTURE.md).
- 1.48.0.2, beyond the task spec: `calibration` is personal; settings personal here are excluded from upstream's
  Zenmoney settings transfer; `accountsView` and `quickSettings` are personal; the choice of slice stays shared.
- `panel_admin` is unchanged: ask the owner if the second user is not an administrator.

## Next
Owner: approve the push, update the add-on, restart it once, try Reload on the iPhone.

Open, no task yet:
- iPhone app: a plain "404: Not Found" after the reload button of the outdated-data notice (reopening the panel from
  the side menu helps). The add-on log has no such request, so the answer did not come from the add-on. Cause unknown;
  1.48.0.3 has a workaround for the button only.
- The notice appears on one device after what looks like a Zenmoney synchronization on the other.

Toolchain note: in Git Bash build with
`MSYS2_ENV_CONV_EXCL=APP_BASE APP_BASE=/`, otherwise the base path turns into a Windows path.
