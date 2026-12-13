# 04 — Ingress: two listeners, path prefix

## Goal
In the add-on, the web UI and its API are reachable only through Home Assistant ingress. The
published port 3000 serves only what KOReader needs. The web app works under any path prefix.

## Design
- **Mode switch:** environment variable `INGRESS_PORT`. Unset or empty: one listener serving
  everything, as before (development, plain Docker, CI). Set (the add-on manifest does it): two
  listeners. A value that is not a valid port, or equals `PORT`, stops the start.
- **Ingress listener** (`INGRESS_PORT`): the whole app. Connections from any address other than
  `INGRESS_ALLOWED_IP` (default `172.30.32.2`, the Supervisor) get 403.
- **Public listener** (`PORT`): only `POST /users/create`, `GET /users/auth`,
  `PUT /syncs/progress`, `GET /syncs/progress/:document` and `/api/plugin/*` (with the password
  of task 03). Everything else is 404, including the list of all progress
  (`GET /syncs/progress`), uploads and the web UI.
- **Path prefix:** the ingress listener takes it from `X-Ingress-Path` (accepted only as a plain
  absolute path) and writes it into `<base href>` of `index.html`. Vite builds with a relative
  `base`; the web app derives the router `basename` and the API URL from the base element.
  Without the header the base is `/`.

## Scope
Fork `dimabutenko/KoInsight`: `apps/server`, `apps/web`, the smoke test in `release.yaml`.

## Constraints
- No new dependencies.
- The KOReader plugin does not change.
- Manifest (`ingress`, `ingress_port`, `ingress_stream`, `INGRESS_PORT`), DOCS and translations
  change in task 06.

## Verification
- Server tests: both listeners' routes, refusal of a foreign address, prefix written and a
  malformed header ignored, `INGRESS_PORT` parsing.
- Server tests and the build pass under Node 22.
- The built server behind a local proxy that adds a prefix and the header: a headless browser
  renders deep links, assets and API data load from under the prefix.

## Definition of Done
- Fork changes committed; `ARCHITECTURE.md`, index and `HANDOFF.md` updated. Push only when approved.
- Not verified on Home Assistant (task 06).
