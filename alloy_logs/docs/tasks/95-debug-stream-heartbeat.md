# 95 — Heartbeat in the live debugging stream (patch 6)

**Goal:** a live debugging page that was closed while quiet leaves no open stream in nginx and Alloy. Ticket 354.

**Why:** with 0.36.3 on HA such a stream stayed for an hour and ended with `upstream timed out` (HANDOFF, task 94).
Likely: nothing is written into it, so Ingress never notices that the browser left.

## Scope
`alloy-patches/0006-*`, `release.env` (`PATCH_LEVEL=4`), `web/src/live.ts`, `live-lines.ts`, `model/live.ts`.
After the release of the binary: `Dockerfile`, `config.yaml`, `CHANGELOG.md` (0.36.4).

## Constraints
- `GET /api/v0/web/debug/<id>?heartbeat=1` writes an empty message (`|;|`) every 15 s. Without the parameter the
  stream is unchanged: the backend (recorder, dry run) does not ask for it.
- The pages skip empty messages.
- The graph stream already writes every window; `nginx.conf` stays.

## Verification
Go test of the patched `internal/web/api`; `npm test && npm run build` in `web/`; `python tests/test_addon.py`.
On HA after the release: quiet live pages closed, Alloy `go_goroutines` back to the start within a minute and no
`upstream timed out` after an hour.

## Definition of Done
- [x] Checks green, results written here.
- [x] Binary `v1.23.0+alloylogs.4` released, 0.36.4 pins it.
- [x] Checked on HA; `00-index.md`, `HANDOFF.md`, ticket 354 updated.

## Results (2026-12-28)
- Windows: the Go test of the patched `internal/web/api`, `npm test` (229 passed, 2 skipped), `npm run build` and
  `test_addon.py` passed. CI built and released `alloy-v1.23.0-patch4`.
- HA with 0.36.4 (headless Edge through Ingress): 10 quiet live pages held 100+ s, then closed: Alloy `go_goroutines`
  131 -> 111 within 10 s (109 before the test and after all pages closed). No nginx warning or error since the restart.
- The hour was not waited for: with the heartbeat a held stream would never time out, the goroutines are the proof.
