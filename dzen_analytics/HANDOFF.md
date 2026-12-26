# Handoff

## Status
1.48.0.1 (data kept by the add-on): pushed, image built and published by CI (`5b650ff`). Installed; the browser data was migrated.

## Verified
- On Home Assistant: a second device opened the data; opening it wrote nothing.
- On Home Assistant: a real synchronization saved to the add-on under the lease, no errors.
- On Home Assistant: add-on started, `api/health` through ingress, migration of the real data (token, operations,
  Zenmoney cache, budgets, settings) in one write.
- `tests/test_server.py`; `tests/e2e.mjs` with a test server in place of nginx.
- CI image build, including `web/apply.sh` and `nginx -t`.
- Upstream 1.48.0 with `web/apply.sh`: type check, build, tests (3 `backupCoverage` tests fail on Windows only,
  with or without the patch: they build a broken path).

## Not verified
- Cleared browser data with the real data; a conflict between two real devices.
- Home Assistant ingress: request size and compression through its proxy, sending changes to Zenmoney.
- Sending changes to a real Zenmoney account.

## Decisions
- New dependency: `python3` from the Alpine repository of the nginx image.
- One revision for the whole storage instead of merging changes (see ARCHITECTURE.md).

## Next
Task `docs/tasks/03-per-user-settings.md` (branch `dzen_analytics/server-storage`; four handoff commits and the spec are
not pushed yet).
