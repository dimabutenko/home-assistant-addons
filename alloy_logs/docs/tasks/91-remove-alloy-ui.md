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
- [ ] Checks green, results written here.
- [ ] `00-index.md` and `HANDOFF.md` updated.
