# KoInsight add-on: architecture

## Decisions (user, 2026-12-13)
- Own fork of KoInsight on GitHub; add-on name and slug stay `KoInsight` / `koinsight`.
- First version: password and CORS fix, dependency update, ingress.
- Features from other forks: catalogue first, the user picks afterwards. Not part of the first version.
- BookOrbit was rejected for now: it replaces the user's Calibre-Web Automated, has no ingress, needs PostgreSQL.

## Baseline
- Upstream `master` at `dda2240`: 8 commits after `v0.2.3`, no new database migrations.
- `master` imports `@koinsight/common/utils/ranges` at run time, but the runtime stage of its `Dockerfile` does not copy `packages/common`: the server crashes on start (reproduced outside Docker). Copying the package is not enough, its sources are `.ts`: the fork's `Dockerfile` compiles it to CommonJS in place of the workspace link.
- Node 22, Express, Knex + SQLite, React + Vite (turbo monorepo); KOReader plugin in `plugins/koinsight.koplugin` (Lua).
- Upstream problems: no authentication on the web UI and API (including delete and upload), CORS `*`, frontend paths bound to `/`, frozen dependencies and base image.

## Proposed design (only the unchanged baseline image is built, `0.3.0-baseline`; the rest is not)
- **Image:** built by GitHub Actions in the fork, `ghcr.io/dimabutenko/ha-addon-koinsight`, `linux/arm64`. Add-on version from `0.3.0` without a `v` prefix. The workflow (`release.yaml` of the fork) runs on tags that start with a digit and pushes only after a start-up smoke test.
- **Two listeners:**
  - ingress port: full web UI and API, accepts only the Supervisor (`172.30.32.2`); Home Assistant login is the authentication;
  - port 3000 (published): only what KOReader needs (kosync routes, `/api/plugin`), protected by a password from an add-on option.
- This removes the web UI from the published port and needs no login page.
- **Path prefix:** Vite relative `base`, router `basename` and API URL from the `X-Ingress-Path` header.
- **CORS:** removed (the UI is same-origin).
- **`map: data:rw`:** remove; Supervisor always mounts `/data`, the key only changes the target path.

## Open questions (answer in the task that needs them)
- Does the KOReader plugin work with `user:password@host` in the server URL (the `stantonb` fork says so)?
- Can kosync user registration be password-protected without breaking KOReader's progress sync?
- Upload of a large `statistics.sqlite` through ingress: is `ingress_stream` needed?
- Without ingress or outside Home Assistant the web UI is not served on port 3000: acceptable, or behind a flag?
