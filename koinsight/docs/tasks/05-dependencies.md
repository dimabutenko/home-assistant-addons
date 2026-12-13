# 05 — Dependencies, base image, runtime image without build tools

## Goal
The next image of the fork is built from supported, patched components and contains only what the
server needs to run.

## Design
- **Node:** 26 (Active LTS since 2026-10-28, end of life 2029-04-30) in the Dockerfile, CI and
  `engines`. Builder `node:26-alpine3.25`.
- **Runtime stage:** plain `alpine:3.25` with upgraded packages, `libstdc++`, and only the `node`
  binary copied from the builder. No npm, npx, corepack, yarn or compiler.
- **Runtime `node_modules`:** production dependencies of the `server` workspace only (no web
  packages, no dev dependencies). `@koinsight/common` stays a compiled CommonJS copy. Of
  `better-sqlite3` only the `linuxmusl` binary is kept. `@vitejs/plugin-react` and `autoprefixer`
  move to the web dev dependencies, otherwise npm installs Vite into the production tree.
- **Install scripts:** `allowScripts` in the root manifest denies the `node-gyp` build of
  `better-sqlite3`, which `npm ci` would otherwise run.
- **Packages:** newest version inside the current major, exact pins as before. A new major only
  where it removes a known vulnerability or a build from source: `better-sqlite3` 13 (N-API,
  bundled `linuxmusl-arm64` binary). Other majors (React, Mantine, React Router, Recharts, Vite,
  Vitest, TypeScript, OpenAI) are left for later: the web UI has no tests.
- **Lockfiles:** delete the unused `apps/server/package-lock.json` and `apps/web/package-lock.json`.
- **Release workflow:** also runnable by hand (`workflow_dispatch`): builds and runs the smoke
  tests, pushes nothing. The smoke test also stores data and checks that no build tools are in
  the image. Workflow actions move to their current majors.

## Scope
Fork `dimabutenko/KoInsight`: manifests, root lockfile, `Dockerfile`, workflows, `CLAUDE.md`,
and code changes the updates force.

## Constraints
- No new dependencies.
- No database migration; a database written by the old dependencies keeps working.
- The KOReader plugin and the add-on manifest do not change (task 06). No release tag.

## Verification
- `npm ci`, server tests and build pass under Node 26.
- A production-only install outside the repository starts the built server: web UI, API, plugin
  zip, upload of a statistics database.
- A database created by the server with the old dependencies is read and written by the new one.
- `npm audit --omit=dev`: what is left is listed with the reason.
- Grype on the runtime base and on the production dependencies, compared with `v0.2.3`.
- Docker build and container start: only in GitHub Actions (no Docker on the PC), after a push.

## Definition of Done
- Fork changes committed; `ARCHITECTURE.md`, index and `HANDOFF.md` updated. Push only when approved.
- The image build is reported as not run until the workflow has passed.
