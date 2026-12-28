# 02 Web client and add-on wiring

**Goal:** the application keeps its data in the storage server behind ingress.
**Scope:** `web/`, `Dockerfile`, `nginx.conf`, `run.sh`, `config.yaml`, docs, `tests/e2e.mjs`.
**Constraints:** direct port 8000 stays browser-only; the build fails when patched upstream code changes.
**Verification:** upstream build with `web/apply.sh`, type check and tests; browser test with two devices.
**Definition of Done:** data and token survive cleared browser data; a stale device cannot overwrite; browser data
is migrated once.
