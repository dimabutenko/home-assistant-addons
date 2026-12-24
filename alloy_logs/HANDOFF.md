# alloy_logs — handoff

## Status
Task 06 (release 0.4.0) is pushed and installed on HA; `IN_PROGRESS` until the log and the user checks pass.
Task 05 (editor UI) stays `IN_PROGRESS` until the user has used the editor.

## HA checks of task 06 (2026-12-24, read-only, through Ingress)
- Passed: version 0.4.0, started, option `config_dir` `/config`; `editable` true, not stale; 5 files without parse errors; all 10
  components healthy; `/-/ready` 200; `GET /pipeline/api/download` returns a zip of the 5 files.
- Not checked: the add-on log (copy message, errors): `supervisor/api` cannot return it and SSH refused the connection. The old and
  new files were not compared for the same reason.
- Baseline download for the comparison after the user's save: `C:\temp\alloy06\baseline.zip` (temporary; delete after the check).
- The add-on's watchdog switch is off on HA.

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
  stays read-only for one release (the copy); task 08 removes it.

## Open
- The user: paste the add-on log from the start of 0.4.0; edit a comment (the header of `00-write.alloy` still names
  `/config/alloy/`), save, see the notice; Download inside the HA panel; check in Grafana that journal, syslog and push lines arrive.
- Then the agent: the saved file differs only in that comment.
- The smart-home docs name the add-on config folder (updated with this task); its `tools/ha_addon.py` cannot write there.

## Next
After the checks above mark 05 and 06 `DONE`. Tasks 07 (stage add/remove/reorder) and 08 (drop the HA config mapping) have no spec
yet; start them in a new chat.

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, HANDOFF.md, docs/tasks/00-index.md and
docs/tasks/06-release-0.4.0.md. Finish the HA checks of task 06 (read-only).
Do not push without approval.
```
