# 02 — Auto sign-in through ingress

## Goal
Opening the add-on panel shows Vikunja already signed in as one local user, with no login screen, under any ingress prefix. The user is created on first start with a random password kept in `/data`; the page works after reload, after the access token expires (refresh cookie), and after a restart.

## Scope
In:
- First-start user creation (CLI `vikunja user create`, or the register endpoint once and then `VIKUNJA_SERVICE_ENABLEREGISTRATION=false`); decide which after reading the pinned source. Password generated into `/data/autologin` (mode 600), never logged.
- A local login helper (busybox `httpd` CGI or a small shell script, no new runtime) behind an nginx `location = /_autologin` reachable only from the ingress proxy. It calls `POST /api/v2/login` (body `username`, `password`, `long_token`) on `127.0.0.1:3456` and returns the response.
- Transport of the refresh cookie: the spike showed the server sets `vikunja_refresh_token` (HttpOnly, path-scoped to `.../api/v1|v2/user/token/refresh`) and nginx rewrites its path with `proxy_cookie_path`. The helper response must reach the browser with that `Set-Cookie` (path-rewritten the same way), or the script must log in itself; pick one and record why.
- An injected script (`sub_filter` before `</head>` of `index.html`) that, when `localStorage.token` is missing or invalid, calls the helper, stores the token as `localStorage.token` (the only browser-side key the spike found) and then lets the app start (or reloads once).
- Spike-based nginx/run.sh/Dockerfile changes needed for this. Option to turn auto sign-in off is out (task 03).
Out: options, icons, CI, `config.yaml`, the listener for other add-ons (task 05), anything on Home Assistant.

## Constraints
- Credentials only in `/data`; the helper endpoint is not reachable without the ingress proxy (`allow 172.30.32.2`) and no port is published.
- The spike found a login rate limit (HTTP 429 after repeated logins from one IP): the script must log in only when no valid token exists, and must not loop.
- No new runtime beyond what the spike image has (alpine, nginx, busybox, curl if needed). Record any added package in `HANDOFF.md`.
- Pinned versions; no real addresses/users/passwords in the repo. Scratch under `C:\temp\vikunja\`, deleted when done.
- Docker is not available on the dev PC: build natively as in task 01 (steps in `HANDOFF.md`), and do not claim an image build that did not run.

## Verification
- Fresh `/data`: start, user is created once; a second start does not create another and keeps the same password file.
- `spike/browser-check.mjs`-style Edge run under two different prefixes: the first page load lands on the dashboard (no `/login`), `localStorage.token` set, no console errors; reload and a deep link stay signed in; deleting `localStorage.token` and reloading signs in again.
- Expiry: after the access token is removed/expired the refresh call (`POST /api/v2/user/token/refresh`) succeeds through the prefix (cookie path ok).
- Direct request to the helper without the ingress source address is refused (local test using the `allow` list).
- Cannot run here: Home Assistant ingress itself and the Docker image build.

## Definition of Done
- [ ] Auto sign-in works as above under two prefixes; what ran and what did not recorded in `HANDOFF.md`.
- [ ] `ARCHITECTURE.md` "Problem 2" updated with the confirmed design.
- [ ] `docs/tasks/00-index.md` updated; spec for task 03 written.
- [ ] Changes committed (explicit paths).
