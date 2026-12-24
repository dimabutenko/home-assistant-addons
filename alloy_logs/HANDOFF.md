# alloy_logs — handoff

## Status
Tasks up to 06 and task 08 are `DONE`. No task is in progress; the spec of task 07 is written and approved. 0.4.1 is pushed and installed on HA.

## HA checks of task 08 (0.4.1, read-only)
- Add-on 0.4.1 started, `config_dir` `/config`, 5 files listed, `editable` true, `stale` false, all 10 components healthy.
- No errors or warnings from Alloy since the last start. nginx warns that the UI bundle is buffered to a temporary file
  (harmless).
- The add-on info does not report mappings, so the missing HA config mapping is checked only by `tests/test_addon.py`.
- Before the push (Windows): `tests/test_addon.py`, `go vet`, `go test`, `npm test`, `npm run build`.

## HA checks (2026-12-24)
- Add-on 0.4.0 started, `config_dir` `/config`, 5 files parsed, all 10 components healthy, log shows the one-time copy and no errors.
- The user edited a comment in `40-push.alloy`, saved (notice shown) and downloaded the files; the reload succeeded.
- Loki through Grafana: journal, container, syslog, host-monitor and camera lines arrive. Host journal lines of systemd, kernel,
  NetworkManager, dockerd and containerd match Loki line by line around the restart and for 30 minutes after it; audit not compared.
- A query at 21:44 UTC showed no `source="journal"` line after the restart; later queries had all of them. Cause not found.
- The add-on's watchdog switch is off on HA.
- Host and add-on logs: `GET /api/hassio/host/logs` and `/api/hassio/addons/<slug>/logs` with `HA_TOKEN` (header `Range`).

## Completed by task 06
`config.yaml` (0.4.0, `app_config:rw`, `config_dir` `/config`), `run.sh` (one-time copy), `nginx.conf` (`/-/reload`, `/-/support`
blocked), default folder in `backend/`, docs, tests.

## Verified for task 06 (2026-12-24, Windows)
`tests/test_addon.py` (includes the copy step of `run.sh` run with `sh` on temporary folders), `go vet`, `go test`, `npm test`,
`npm run build`. Not run: `nginx -t`, Docker image build, the mappings and the copy on HA.

## Completed by task 05
`ui/src/model/edit.ts`, `diff.ts`, `Editor.tsx`, changes in `App.tsx`, `Details.tsx`, `usePipeline.ts`; `commentStart`;
`backend/download.go` (`GET /api/download`, zip); `client_max_body_size 4m` for `/pipeline/api/`.

## Verified for task 05 (2026-12-24, Windows)
`npm test`, `npm run build`, `go vet`, `go test`, `tests/test_addon.py`. Headless Edge against local Alloy 1.23.0, the built
backend and UI behind a small proxy with the nginx paths and the CSP: stage and comment save byte-exact (CRLF, Cyrillic), 422 and
409 leave the file untouched, zip content, component save, blocked node click with unsaved text; no CSP errors.
Not run: nginx itself (body size), Docker image build, anything on HA.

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

- The files are in the add-on config folder, so no AppArmor profile and no write access to the HA config folder. The HA mapping
  was read-only for one release (the copy) and is removed in 0.4.1.

## Open
- The smart-home docs name the add-on config folder; its `tools/ha_addon.py` cannot write there.
- The files on HA have older header comments than the copies in smart-home (`00-write`, `30-syslog`), and `40-push` has the user's
  test comment.

## Next
Task 07: `docs/tasks/07-stage-operations.md`. The spec is approved. A new chat is fine: the spec holds what
is needed.

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, HANDOFF.md, ARCHITECTURE.md and
docs/tasks/07-stage-operations.md. The spec is approved: implement task 07.
```
