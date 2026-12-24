# 04 — Save backend

**Goal:** `alloy-graph` can replace one `*.alloy` file safely: a save either ends with Alloy running the new content, or leaves the
files and Alloy as they were and says why.

## Scope
`backend/` (new `save.go`, `save_test.go`; `main.go`, `pipeline.go`), `run.sh` (new flags), `tests/test_addon.py`.
Not here: the UI (05), `map: rw`, AppArmor, version and CHANGELOG (06).

## API
- `GET /api/pipeline`: each file also gets `source` (whole text) and `hash` (SHA-256 hex of its bytes); the response gets `editable`.
- `PUT /api/file`, JSON `{"name": "30-syslog.alloy", "base": "<hash>", "content": "<whole new file>"}`. Success: `200 {"hash": "..."}`.

| Status | When |
|---|---|
| 400 | bad JSON, not `application/json`, content not valid UTF-8, over the size limit (512 KiB) |
| 403 | editing is off |
| 404 | `name` is not an existing regular `*.alloy` file directly in the config folder (no paths, no symlinks, no `zz-logging.alloy`) |
| 409 | the hash of the file on disk differs from `base`; nothing is touched |
| 422 | `alloy validate` failed; nothing is touched; its output is returned |
| 502 | reload failed, the previous state is restored; the reload error is returned |
| 500 | I/O error, or the restore also failed; the message names the backup |

Errors are `{"error": "..."}`. Only existing files can be saved: no create, rename or delete.

## Save order (one save at a time)
1. Check `name` and `base`.
2. Build a temporary folder: all `*.alloy` of the config folder, the edited one replaced, plus `zz-logging.alloy` from the running
   copy. Run `alloy validate` on it (with a timeout; `LOKI_URL` and `JOURNAL_PATH` come from the environment).
3. Check `base` again, then copy the old file to `/data/backups/<name>.<UTC time>`; keep the newest 10 per file.
4. Write atomically: a temporary file in the config folder (name not ending in `.alloy`), fsync, rename. Keep the file mode.
5. Snapshot the running copy, then make it equal to the validated folder.
6. `POST http://127.0.0.1:12346/-/reload`.
7. On failure of 5 or 6: restore the file and the running snapshot, reload again.

Step 5 also applies changes made outside the UI to **other** files (the stale banner case): they are part of what was validated.

## Editing is off
`run.sh` passes `-editable` only when `config_dir` is `/homeassistant/alloy` (a trailing slash is allowed). Without the flag
`PUT` returns 403. Paths of the alloy binary, the reload URL and the backup folder are flags, so tests need no real Alloy.

## Constraints
- Untouched bytes stay identical: the backend writes `content` as received (CRLF, no added newline).
- No new dependencies. Never log file contents (they may hold secrets).
- A failed save must not stop or restart log collection.

## Verification
- `go vet ./... && go test ./...`: every status in the table; byte-exact write; backup and pruning; restore after a failed reload;
  failed restore; two saves with the same `base` (second gets 409).
- Against a local Alloy 1.23.0: a good save, a validate error, and a config that passes validate but fails on reload (for example a
  taken listen port). Record what the reload endpoint returns and whether Alloy runs the old pipeline again after the restore. If
  no such case can be produced, say so in `HANDOFF.md`.
- `python tests/test_addon.py`.

## Definition of Done
Checks green, what did not run is listed in `HANDOFF.md`. Not released: on HA the folder stays read-only until 06.
