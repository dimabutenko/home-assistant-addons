# Architecture — vikunja add-on

Status: task 05 API listener done 2026-12-22 (0.2.0, native check only); task 01 spike done (GO); task 02 auto sign-in done 2026-12-22; task 03 add-on files done 2026-12-22 (`config.yaml` 0.1.0, option `autologin`, docs, icons, tests; verified natively, image never built).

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

## Problem 2: automatic sign-in, one account per Home Assistant user (task 06, 2026-12-28)
Vikunja has local users, no "no-auth" mode and no trusted-header login, so a helper signs people in with generated passwords.
- **Identity:** Supervisor ingress sets `X-Remote-User-Id`, `-Name`, `-Display-Name`, `-Groups` from the ingress session and drops the same headers sent by a client, in any letter case; the session's user id is filled in by Core (checked in the source of Supervisor 2026.12.4 and Core; not attacked on a live system). Only the ingress proxy reaches `/_autologin`.
- **Helper:** `ha_users.py` (Python stdlib) on `127.0.0.1:3457`; nginx proxies `POST /_autologin` to it. Accounts are made with `vikunja user create` on the first visit (registration stays closed), state in `/data/ha_users.json` (mode 600).
- **Owner = first visitor** (user decision): the headers carry no owner flag, and asking Home Assistant would need admin access to the Supervisor or Core API; an option naming the owner was rejected too. On installs with `/data/autologin` the old account is renamed (`vikunja user update <id> -u ... -a default`; without `-a` the command clears the avatar provider), and the credentials file follows the rename.
- **Others:** read-only share (permission 0) of `shared_project_id`, made with the owner's login. Vikunja's instance admin flag is a licensed feature upstream, so the owner is only the owner of their projects.
- **Only the owner creates projects (task 07):** nginx sends project create, duplicate, import, trash restore and MCP requests through `auth_request` to the helper (`GET /_owner`, by `X-Remote-User-Id`). The `Inbox` that `vikunja user create` makes for the others is deleted by its owner (v2.9.1 `trashProject` refuses only someone else's default project). Not on 8100.
- **Email change (task 08):** nginx sends `user/settings/email` (`PUT` in API v2, which the frontend uses, `POST` in v1) to the helper, which replaces the password with that of the account of this Home Assistant user and forwards the caller's token; Vikunja rejects a token of any other account (password mismatch). The mailer is off, so the address changes at once.
- **Display name:** copied through `POST /api/v1/user/settings/general` when it changes in Home Assistant. The CLI has no name flag.
- **Injected script** (`autologin.js`; no `$` and no single quote except `$http_x_ingress_path`): asks `GET /_whoami` (nginx echoes the user id header) and keeps the id next to the token. Same person: keep or refresh the token. Another person: log the old session out, drop the token, sign in.
- **Service worker:** left as upstream. Its precache list has no `index.html`, and `/api/` requests are network-only (everything under ingress is below `/api/`).
- **Rate limit:** every login comes from one address, so `VIKUNJA_RATELIMIT_NOAUTHLIMIT=60` (default 10).
- **Panel:** `panel_admin` keeps its default `true`: administrators only.
- **Option `autologin: false`:** no helper, `/_autologin` is 404, nothing injected, registration open.

## Data and secrets
- `VIKUNJA_DATABASE_TYPE=sqlite`, `VIKUNJA_DATABASE_PATH=/data/vikunja.db`, `VIKUNJA_FILES_BASEPATH=/data/files`.
- `VIKUNJA_SERVICE_SECRET` generated once into `/data/secret` (otherwise sessions die on every restart).
- Container runs as root (HA add-on convention); no privileges requested.

## Packaging
- `config.yaml`: `ingress: true`, `ingress_port` (nginx), `arch: [aarch64]` (amd64 was added in task 03 and dropped in 0.2.1: the user's host is aarch64, so CI builds arm64 only and pushes the version tag and `latest` directly), `image: ghcr.io/dimabutenko/ha-addon-vikunja`, watchdog on `/api/v1/info`. Own workflow `.github/workflows/build-vikunja.yml` with a `paths:` filter.
- Standard files from the `new-addon` skill (README, DOCS, CHANGELOG, translations, icon, logo, tests, `reference.md` row).

## Problem 3: other add-ons and Home Assistant creating tasks (task 05, done 2026-12-22)
Second nginx `server` on `8100` (no `ports:` entry; reachable only on the add-on network as `http://<addon-hostname>:8100`). Decisions:
- A `map` on `Authorization` accepts only `Bearer tk_<hex>` (Vikunja API tokens; the `tk_` prefix was observed in v2.9.1). A session JWT or a malformed token gets 401 in nginx, before Vikunja.
- Only `/api/v1/` and `/api/v2/` are proxied; everything else is 404. Refused with 403 even with a valid token: login, logout, register, auth, `user/token|password|settings|deletion|confirm|totp|export`, `tokens` (no token management with a token), link-share auth, `ws`. `Set-Cookie` is dropped, no `sub_filter`, no `/_autologin`.
- No IP allow-list on 8100 (the port is not published; the Supervisor network range was not verified here, so a wrong list could lock callers out).
- Verified natively (v2.9.1 official Windows build, not the container): tokens are created with `PUT /api/v1/tokens` or `POST /api/v2/tokens` (body: title, permissions map, expires_at). Task creation works with both `PUT /api/v1/projects/:id/tasks` and `POST /api/v2/projects/:id/tasks`; read with `GET /api/v1/tasks/:id`. Permission set used: `tasks`: create, read_one, read_all; `projects`: read_all, read_one (+ create for projects). Routes list: `GET /api/v1/routes`. An operation not granted to the token (task delete) was refused by Vikunja with 401.

## Spike findings (task 01, v2.9.1; 2026-12-22) � verdict: GO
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
Not verified: real Supervisor ingress (header and prefix stripping assumed from `part_db`-style behaviour), watchdog (disabled in the instance), `Content-Length`/ETag side effects of `sub_filter` under HA, behaviour on a non-localhost host.

## Open risks
- Build time and size (first Actions run, 2026-12-22, native runners, cold cache): arm64 1m58s, amd64 3m40s, manifest 26s; compressed image 41.1 MB (arm64) / 43.5 MB (amd64), 7 layers. Image is public on ghcr with `0.1.0` and `latest` as a multi-arch index. Acceptable; no action. Whether the image actually starts is still unverified until installed on Home Assistant.
- Pin digests of base images (spike Dockerfile pins tags only).
- Auto sign-in is verified only behind a test ingress mimic; real Supervisor ingress (Set-Cookie passthrough, X-Ingress-Path) is checked in task 04.
