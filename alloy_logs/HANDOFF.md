# alloy_logs — handoff

## Status
Task 04 (save backend) DONE, committed, not pushed, not released (version stays 0.3.0, the config folder stays read-only until 06).
Stage 1 (0.3.0, pushed c9d29fa) runs on HA and is checked through Ingress.

## Completed by task 04
`backend/save.go`, `backend/save_test.go`; `source`/`hash`/`editable` in `GET /api/pipeline`; `-editable` in `run.sh`; a check in
`tests/test_addon.py`.

## Verified (2026-12-24)
- `go vet`, `go test` (also on the real smart-home files), `tests/test_addon.py`.
- Windows, local Alloy 1.23.0 + the built backend: good save 200; syntax error 422, nothing touched; `local.file` with a missing file
  passes validate, reload returns 400 ("error during the initial load: ..."), the save returns 502, file and running copy are
  restored and the old components are healthy.
- A taken listen port (`loki.source.syslog`) does **not** fail the reload: 200, the component even reports healthy.
- HA, 0.3.0 through real Ingress (headless Edge, the ingress URL itself, not inside the HA panel frame): `/pipeline/` and assets 200,
  CSP, API lists 5 files without parse errors, component graph all healthy, `loki.process.journal` stage page. Only error:
  `favicon.ico` 404.

## Not verified
- Save on Linux / on HA: `run.sh` with the new flag (only `sh -n`), Docker image build of this code (no Docker on this PC),
  symlink rejection (cannot create symlinks on this PC, the test skips that case).

## Decisions
- Files are the source of truth, parsed by `github.com/grafana/alloy/syntax`; edges come from references in the files, the Alloy API
  only gives health. Stage pages are separate from the component graph. See `ARCHITECTURE.md`.
- New dependencies: Go `alloy/syntax`; npm `react`, `react-dom`, `@xyflow/react`, `@dagrejs/dagre`; dev `vite`, `typescript`,
  `@vitejs/plugin-react`, types (exact versions in the lockfile).
- Stage classes only describe type and summary; `validate()`, `toAlloy()` and form schemas come with stage 2.

## Open
- For 05: nginx has the default `client_max_body_size` of 1 MiB, below what a 512 KiB file can take in JSON in the worst case.
  `editable` is true on HA with the default folder even while the mapping is read-only (until 06 a save there ends in 500).
- `run.sh` tells to copy `instances/home/logs/alloy/*.alloy` to HA; after editing on HA such a copy would overwrite UI edits.
- Offered, not decided: block `/-/reload` and `/-/support` in nginx (both reachable through Ingress today).
- Root `CLAUDE.md` is over its size limit (not part of this task).

## Next
Write the spec `docs/tasks/05-editor-ui.md` (text editor per component or stage, comment field, diff, download button), get it
approved, then implement. Start in a new chat.

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md (section "Stage 2"), HANDOFF.md,
docs/tasks/04-save-backend.md (the API) and docs/tasks/00-index.md. Write the spec docs/tasks/05-editor-ui.md and show it to me
for approval before any code. Do not push without approval.
```
