# 91 — Remove the Alloy UI

**Goal:** the add-on serves only its own page; the stock Alloy UI is not reachable. Decided by the user, 2026-12-28.

## Scope
`nginx.conf`, `web/` (the **Alloy UI** link), `tests/test_addon.py`, `docs/tasks/45-check/` if it depends on the removed
parts, `DOCS.md`, `ARCHITECTURE.md`, `README.md`, `CHANGELOG.md`.

## Constraints
- After 90.
- nginx passes to Alloy only what is used: `GET /api/v0/web/...`, `/-/ready` (watchdog), and `/-/healthy`, `/metrics`.
  Find every relative request of `web/` first. Everything else is not proxied; `/` still redirects to `pipeline/`.
- `ingress-fix.js` and the `sub_filter` of the Alloy page go away. Port, `allow`/`deny` and the CSP stay.
- Alloy's own listener on 127.0.0.1:12346 does not change.

## Verification
`npm test`, `npm run build`, `python tests/test_addon.py`; behind the real nginx with the patched Alloy: our pages work,
`/graph`, `/component/...`, `/-/reload` and `/-/support` do not reach Alloy (check with a stub for the last two).

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28)
- `nginx.conf` passes to Alloy `/api/v0/web/` (other methods than GET and HEAD: 403), `/-/ready`, `/-/healthy` and
  `/metrics`; every other path is 404, `/-/reload` and `/-/support` stay 403. Each `proxy_pass` has a path, so Alloy gets
  the normalized path, not the one of the request. `ingress-fix.js`, the `sub_filter` of the Alloy page, the `$connection_upgrade`
  map and the **Alloy UI** link are removed. The CHANGELOG entry 0.36.0 (not released) now covers tasks 87-91.
- `45-check/serve.sh` deleted every line with `deny all;`, the new `limit_except` too: it now deletes only the server rule.
- `npm test`: 229 passed, 2 skipped, 0 failed; `npm run build`, `python tests/test_addon.py` and `45-check/headers.sh`
  passed.
- Windows, nginx 1.31 with this config and a stub which logs what arrives: only the four paths reach it; `/graph`,
  `/component/...`, `/-/reload`, `/-/support` (also written with `..`, `%2F`, `%2D`, `//`) and POST, PUT, DELETE of the
  API do not.
- Windows, patched Alloy `+alloylogs.3` behind the same config, headless Edge: graph with line rates, stage page, panel of
  `loki.write` with its details, live debugging of `loki.relabel`, debugger page. No request to Alloy failed. A recording
  of the debugger was not made (the check's own `livedebugging` file makes the backend answer 409).
- Not verified: the Docker image (its nginx version), HA.
