# 38 — Angular front end: skeleton, build and CSP

**Goal:** an empty Angular Material application in `web/` that builds, loads the pipeline from the backend and runs
behind the CSP of the add-on without a violation.

## Scope
- `web/`: Angular and Angular Material (latest at implementation; `esp_rs_builder/web` had 22.3), lockfile, build.
- The model is imported from `../ui/src/model` and not copied; it moves to `web/` in the switch task.
- Top bar as today (logo, links, Download), Roboto from the repository, light and dark as today.
- One request for the pipeline, shown as the names of the components, to prove the relative API URLs.
- CSP: find the header the application needs. Expected: `default-src 'self'; style-src 'self' 'nonce-<id>'`, with the
  id of each response written into `ngCspNonce` of `index.html` by nginx. Record the exact nginx lines in
  `ARCHITECTURE.md`; a reload must never pair a cached page with a new nonce.
- Out: any change to the released page, `Dockerfile`, `nginx.conf` or the add-on version.

## Constraints
- Relative URLs only, no `target="_top"`, no inline scripts or event handlers (critical CSS inlining off), no external
  fonts, styles or CDN. No `'unsafe-inline'` without the user's approval.
- The model uses `.ts` import paths and is built by TypeScript 7.1 in `ui/`; Angular brings an older compiler. Both
  builds and `node --test` must keep working on the same model files.

## Verification
`cd web && npm run build`; `cd ui && npm test && npm run build`. Headless Edge through a local proxy with the nginx
paths and the CSP against the backend and a copy of configs: no console errors, Material styles applied, light and
dark, also after a reload.

## Definition of Done
The build and the browser check pass; versions, CSP and nginx lines are in `ARCHITECTURE.md`; index and handoff
updated. The user can open the running page.
