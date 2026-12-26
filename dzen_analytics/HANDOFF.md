# Handoff

## Status
1.48.0.2 (personal settings per Home Assistant user, task 03): committed on `dzen_analytics/server-storage`, **not
pushed**, so the image is not built. 1.48.0.1 is installed and works.

Task 03 stays `IN_PROGRESS` until both users are seen on Home Assistant.

## Verified (1.48.0.2, locally)
- `tests/test_server.py` (12 tests).
- `tests/e2e.mjs` with two users on a fresh upstream 1.48.0 with `web/apply.sh`: separate answer and theme, personal
  writes leave the other page usable, calibration recalculated, a shared write still makes a page stale.
- Upstream build and `tsc -b`; upstream tests: 3346 pass, 3 `backupCoverage` tests fail (Windows path, as before).
- Header names and that the Supervisor drops the browser's copies: `supervisor/api/ingress.py` (main branch).

## Not verified
- On Home Assistant: the headers, both users (the log has one `Home Assistant user: '<name>'` line per user).
- CI image build of 1.48.0.2.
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
Owner: approve the push, update the add-on, open the panel as each user. Toolchain note: in Git Bash build with
`MSYS2_ENV_CONV_EXCL=APP_BASE APP_BASE=/`, otherwise the base path turns into a Windows path.
