# Architecture — vikunja add-on

Status: design only (nothing built or run yet). Written 2026-12-22.

## Goals
1. Vikunja reachable through Home Assistant ingress (sidebar panel).
2. No sign-in screen: Home Assistant already authenticated the person (decision of the user, 2026-12-22, "variant B").
3. All state in `/data`; included in add-on backups.

## Problem 1: ingress sub-path
Ingress serves the app under `/api/hassio_ingress/<token>/`, different for every installation. Vikunja fixes the frontend base path at **build time** (`VIKUNJA_FRONTEND_BASE`), and the official image is `scratch` with the frontend embedded in the Go binary.

Design:
- Our own multi-stage Dockerfile builds the frontend from the pinned upstream tag with the placeholder base `/__VIKUNJA_BASE__/`, builds the Go binary with it embedded, and runs it on alpine.
- nginx listens on `ingress_port`, strips the ingress prefix, proxies to Vikunja on `127.0.0.1:3456`, and `sub_filter` replaces the placeholder with the `X-Ingress-Path` request header in HTML/JS/CSS (upstream compression off, `sub_filter_once off`).
- Only the Supervisor ingress proxy (`172.30.32.2`) is accepted; the same pattern as `part_db/ha-ingress.conf`.

## Problem 2: automatic sign-in
Vikunja has local users, no "no-auth" mode and no trusted-header login.
Design (to be confirmed by the spike, task 01):
- On first start the add-on creates one local user with the CLI (`vikunja user create`), with a random password stored in `/data` (mode 600). Registration is disabled afterwards (`VIKUNJA_SERVICE_ENABLEREGISTRATION=false`).
- A small local helper (nginx location backed by a tiny script) logs in as that user server-side and returns the session data. The `index.html` served through ingress gets a small injected script (`sub_filter` before `</head>`) that stores it in the browser the same way the Vikunja login page does, before the app starts.
- Exposure: ingress requests are already authenticated by Home Assistant (admin-only panel by default). The helper endpoint is reachable only from `172.30.32.2`. No published port (no direct access), so nobody else can reach the auto-login.
- Trade-off recorded for `DOCS.md`: everyone who can open the panel acts as that one user. Several people with separate accounts are out of scope. An option to turn auto-login off (normal Vikunja login) is planned.

## Data and secrets
- `VIKUNJA_DATABASE_TYPE=sqlite`, `VIKUNJA_DATABASE_PATH=/data/vikunja.db`, `VIKUNJA_FILES_BASEPATH=/data/files`.
- `VIKUNJA_SERVICE_SECRET` generated once into `/data/secret` (otherwise sessions die on every restart).
- Container runs as root (HA add-on convention); no privileges requested.

## Packaging
- `config.yaml`: `ingress: true`, `ingress_port` (nginx), `aarch64`, `image: ghcr.io/dimabutenko/ha-addon-vikunja`, watchdog on `/api/v1/info`. Own workflow `.github/workflows/build-vikunja.yml` with a `paths:` filter.
- Standard files from the `new-addon` skill (README, DOCS, CHANGELOG, translations, icon, logo, tests, `reference.md` row).

## Open risks (unverified)
- Vikunja 2.x token/refresh-cookie handling under a sub-path.
- Service worker scope.
- `API_URL` derivation in `index.html` and placeholder replacement inside Vite dynamic chunks and CSS.
- Exact browser-side storage format the login page uses (read from the pinned frontend source in task 01).
- Build time and size of the node + Go build on the CI runner for arm64.
