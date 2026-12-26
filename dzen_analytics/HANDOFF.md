# Handoff

## Status
1.48.0.1 (data kept by the add-on): written, built and tested on the development machine. Not yet installed.

## Verified
- `tests/test_server.py`; `tests/e2e.mjs` with a test server in place of nginx.
- Upstream 1.48.0 with `web/apply.sh`: type check, build, tests (3 `backupCoverage` tests fail on Windows only,
  with or without the patch: they build a broken path).

## Not verified
- The image (no Docker here): nginx config, `run.sh`, python3 in the image.
- Home Assistant ingress: request size and compression through its proxy, migration of the real data.
- Synchronization and sending with a real Zenmoney account.

## Decisions
- New dependency: `python3` from the Alpine repository of the nginx image.
- One revision for the whole storage instead of merging changes (see ARCHITECTURE.md).

## Next
Install, open the panel first in the browser that has the data, then check a second device.
