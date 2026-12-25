# 11 — Header of the graph page like the Alloy UI

**Goal:** the top bar of `/pipeline/` looks like the one of the original Alloy UI.

## Scope
`ui/src/App.tsx`, `ui/src/style.css`, the logo as a file in `ui/`; the `CHANGELOG.md` entry `0.6.0`.

- The same height and spacing as the original bar, with its logo.
- The links (Alloy UI, Pipeline) and Download styled like the links of the original bar.
- Sources (Alloy 1.23.0, `internal/web/ui/src/`): `features/layout/Navbar.tsx`, `features/layout/Navbar.module.css`,
  `images/logo.svg`. Note where the logo comes from and its license.

## Constraints
- No new dependencies. CSP `default-src 'self'`: no inline or external assets, relative URLs.
- Version stays 0.6.0 (not pushed yet).

## Verification
`npm test && npm run build`, `python tests/test_addon.py`, a headless Edge screenshot (dark and light) behind the CSP.

## Definition of Done
Checks green, committed; the user has seen a screenshot.
