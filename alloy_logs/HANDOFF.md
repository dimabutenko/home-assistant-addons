# alloy_logs — handoff

## Status
Stage 1 of the pipeline graph (read-only, 0.3.0): tasks 01-03 DONE, pushed (c9d29fa), **not yet checked on HA**.

## Verified (2026-12-24, Windows)
- `tests/test_addon.py`, `go vet`, `go test` (also on the real smart-home files), `npm test`, `npm run build`.
- Go cross-builds for linux/amd64 and arm64; the lockfile has the Linux binaries of the build tools.
- Real `nginx.conf` (paths and ports changed) + local Alloy 1.23.0 + backend + an Ingress-like prefix proxy, headless Edge: link in the
  Alloy UI, component graph with health, stage pages, three nested `stage.match`, stale banner. Only console error: `favicon.ico`.

## Not verified
- Docker image build (no Docker on this PC), the add-on on the HA host, the page through the real HA Ingress, `run.sh` on Linux.
- Build time and memory on the HA host (the image now builds Node and Go).

## Decisions
- Files are the source of truth, parsed by `github.com/grafana/alloy/syntax`; edges come from references in the files, the Alloy API
  only gives health. Stage pages are separate from the component graph. See `ARCHITECTURE.md`.
- New dependencies: Go `alloy/syntax`; npm `react`, `react-dom`, `@xyflow/react`, `@dagrejs/dagre`; dev `vite`, `typescript`,
  `@vitejs/plugin-react`, types (exact versions in the lockfile).
- Stage classes only describe type and summary; `validate()`, `toAlloy()` and form schemas come with stage 2.

## Open
- Checked on HA 2026-12-24 (read-only): installed 0.2.5, 0.3.0 offered, state `stopped` (boot `auto`, watchdog off). The cause is
  unknown: the log could not be read through the websocket `supervisor/api`. Logs are not being collected while it is stopped.
- Rechecked twice later the same day: 0.3.0 installed, state still `stopped`, so `/pipeline/` through Ingress is still not checked.
  Waiting for the user to start the add-on or send its log.
- Stage 2 (decided by the user 2026-12-24, see `ARCHITECTURE.md`): HA holds the master copy; download button; a comment field in the
  editor; save rewrites the whole file; forms later. No code.
- Spec `docs/tasks/04-save-backend.md` is **approved** (user, 2026-12-24); saving covers existing files only, no create. Planned: 05 editor UI (text, comment
  field, diff, download button), 06 `homeassistant_config:rw` + AppArmor + release 0.4.0. Forms are a later release.
- `run.sh` tells to copy `instances/home/logs/alloy/*.alloy` to HA; after editing on HA such a copy would overwrite UI edits.
- Offered, not decided: block `/-/reload` and `/-/support` in nginx (both reachable through Ingress today).
- Root `CLAUDE.md` is over its size limit (not part of this task).

## Next
Implement task 04 in a new chat. The Ingress check of 0.3.0 stays open until the add-on runs.

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md (section "Stage 2"), HANDOFF.md
and docs/tasks/04-save-backend.md. The spec is approved: implement task 04, verify it, update 00-index.md and HANDOFF.md, commit.
If the add-on is running on HA, also verify /pipeline/ through HA Ingress. Do not push without approval.
```
