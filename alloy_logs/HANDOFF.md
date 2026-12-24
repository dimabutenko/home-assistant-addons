# alloy_logs — handoff

## Status
Task 05 (editor UI) is implemented and committed, `IN_PROGRESS` until the user has looked at the page. Not pushed, not released
(version stays 0.3.0, the config folder stays read-only until 06). Stage 1 (0.3.0) runs on HA and is checked through Ingress.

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

## Open
- For 06: check on HA that the Ingress panel frame allows the download. `editable` is true on HA with the default folder even while the mapping is read-only (until 06 a save there ends in 500).
- `run.sh` tells to copy `instances/home/logs/alloy/*.alloy` to HA; after editing on HA such a copy would overwrite UI edits.
- Offered, not decided: block `/-/reload` and `/-/support` in nginx (both reachable through Ingress today).
- Root `CLAUDE.md` is over its size limit (not part of this task).

## Next
The user looks at the editor; then mark 05 `DONE`. After that: spec 06 (`homeassistant_config:rw`, AppArmor, release 0.4.0).
Task 07 (add, remove and reorder stages in the UI) was added by the user; it has no spec yet. Start in a new chat.

```
Add-on alloy_logs in E:\src\home-assistant-addons. Read alloy_logs/CLAUDE.md, ARCHITECTURE.md (section "Stage 2"), HANDOFF.md
and docs/tasks/00-index.md. Write the spec docs/tasks/06-release-0.4.0.md and show it to me for approval before any code.
Do not push without approval.
```
