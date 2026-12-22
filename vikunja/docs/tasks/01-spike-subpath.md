# 01 — Spike: Vikunja under a sub-path

## Goal
Prove that Vikunja, built with a placeholder frontend base and fronted by nginx that substitutes the real ingress prefix, loads and works (login page, API calls, navigation, reload on a deep link) under an arbitrary prefix. Result is a go/no-go for `ARCHITECTURE.md` problem 1, plus the facts needed for task 02.

## Scope
In:
- Pick the exact upstream tag (latest stable at the time; v2.9.1 as of 2026-12-22) and read the pinned frontend source for: base handling (`VIKUNJA_FRONTEND_BASE`, router base), `API_URL` derivation, service worker, token/refresh-cookie storage, and the exact browser-side login storage format.
- `Dockerfile` (multi-stage: frontend with placeholder base, Go binary, alpine runtime with nginx), `nginx.conf` template, minimal start script.
- Run it locally (no Home Assistant) and fetch pages with `X-Ingress-Path: /api/hassio_ingress/testtoken` and a second, different prefix.
- Record findings in `ARCHITECTURE.md` (risks list) and `HANDOFF.md`.
Out: auto sign-in, options, icons, CI, `config.yaml` finalisation, anything on Home Assistant.

## Constraints
- Pinned versions everywhere; build inputs from the upstream tag only.
- No secrets, addresses or real data in the repo. Scratch under `C:\temp\vikunja\`, deleted when done.
- Do not add other dependencies than nginx, Node/pnpm and Go for the build; record versions in `HANDOFF.md`.
- If Docker is not available on this PC, say so and fall back to building the pieces natively; do not claim an image build that did not run.

## Verification
- `docker build` succeeds (or the stated fallback).
- Run the container; with the header set, `curl` of `/`, the main JS asset and CSS contains the header prefix and no remaining `__VIKUNJA_BASE__`.
- `/api/v1/info` answers through the prefix. A headless browser (Edge) opens the page under the prefix: login page renders, no console errors about assets, a deep link reload works, a service worker (if any) registers under the prefix scope.
- Same check with a second, different prefix on the same container.
- Pass = all above; otherwise record exactly what failed and propose the alternative.

## Definition of Done
- [ ] Findings and go/no-go written in `ARCHITECTURE.md` and `HANDOFF.md`, with what ran and what did not.
- [ ] `docs/tasks/00-index.md` updated; spec for task 02 written.
- [ ] Spike files committed in `vikunja/` (explicit paths).
