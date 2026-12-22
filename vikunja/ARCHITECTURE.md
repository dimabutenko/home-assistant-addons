# Architecture â€” vikunja add-on

Status: task 01 spike done 2026-12-22 (GO for the sub-path design). Nothing else built.

## Goals
1. Vikunja reachable through Home Assistant ingress (sidebar panel).
2. Other add-ons / Home Assistant can create tasks automatically through the Vikunja API (user request, 2026-12-22; see "Problem 3").
3. No sign-in screen: Home Assistant already authenticated the person (decision of the user, 2026-12-22, "variant B").
4. All state in `/data`; included in add-on backups.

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

## Problem 3: other add-ons and Home Assistant creating tasks
Vikunja has a REST API with API tokens (created in the UI, permission-scoped; model present in v2.9.1, endpoint not yet exercised). Ingress is browser-only, so a second nginx listener (internal add-on network only, no published port) forwards to Vikunja and accepts API-token requests only, with no auto sign-in. Callers: `http://<addon-hostname>:<port>/api/v2/...` with `Authorization: Bearer <token>`. Planned as task 05; independent of problems 1 and 2.

## Spike findings (task 01, v2.9.1; 2026-12-22) — verdict: GO
What ran: frontend built with `VIKUNJA_FRONTEND_BASE=/__VIKUNJA_BASE__/`, Go binary built with it embedded, `nginx.conf` in front, a test-only front proxy that mimics Supervisor ingress (strips the prefix, sets `X-Ingress-Path`), Edge headless (puppeteer-core) under two different prefixes. Native Windows build, not the container image.
Confirmed:
- Placeholder appears in `index.html`, `index-*.js`, lazy chunks, CSS, `sw.js`, `manifest.webmanifest`; all are rewritten by `sub_filter` (zero left under both prefixes). The manifest is served as `text/plain` by Vikunja, so `text/plain` is in `sub_filter_types`.
- **Extra rewrite needed:** `index.html` has `window.API_URL = ''`, so the SPA calls `/api/v2` from the site root and ignores the base; nginx also rewrites it to the prefix.
- **Refresh cookie** `vikunja_refresh_token` is path-scoped (`/api/v1|v2/user/token/refresh`, prefixed with the `publicurl` path); `proxy_cookie_path ~^(/.*)$ $http_x_ingress_path$1` fixes it; refresh through the prefix returned 200.
- **Websocket** `/api/v2/ws` needs `Upgrade`/`Connection` headers in nginx (without them 426).
- `VIKUNJA_CORS_ENABLE=false` is required when `publicurl` is not set (otherwise Vikunja exits at start).
- Login page renders, UI login works, token in `localStorage.token`, deep-link reload keeps the session, service worker registers with scope = the prefix, no console errors, no requests outside the prefix.
- Login endpoint `POST /api/v2/login` returns `{"token": ...}` and sets the refresh cookie. A login rate limit exists (HTTP 429 after repeated logins).
- Upstream license: AGPLv3 (`LICENSE` of the tag).
Not verified: real Supervisor ingress (header and prefix stripping assumed from `part_db`-style behaviour), Docker image build (Docker unavailable), arm64, `Content-Length`/ETag side effects of `sub_filter` under HA, behaviour on a non-localhost host.

## Open risks
- Build time and size of the node + Go build on the CI runner for arm64 (task 04).
- Pin digests of base images (spike Dockerfile pins tags only).
- Auto sign-in design (Problem 2) still unverified: task 02.
