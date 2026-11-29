# 23 — ESPHome-style UI: backend protocol the frontend expects (draft, concrete after task 21)

## Goal
`builder-server` implements the calls the copied frontend makes (the inventory of task 21: WebSocket commands and HTTP routes), on top of what exists (device store 17, build history 19, validation, parse, secrets), so the screens work with real data from our schemas and builds.

## Scope (to be made concrete by task 21)
- A protocol layer (module in `builder-server`) mapping each frontend call to the engine/server functions; unknown or not-applicable calls (OTA, API encryption keys, ESPHome-only components) answer with a clear "not supported" error that the UI shows, never a crash.
- Component and board catalogue endpoints generated from `schemas/` (including stubs/coverage from task 11), config validation with paths for the editor, install/compile with streamed logs, device list with status.
- Versioned: the protocol version we implement is pinned in code and docs; a mismatch is reported.
- Docs: `ARCHITECTURE.md` (protocol table), `CHANGELOG.md`, version bump.

## Constraints
- Same invariants as before: peer guard on every route including the WebSocket, no secret values in any response except the explicit secrets editor calls, atomic writes, `/data` only.
- The existing `/api/*` stays working until task 24 removes the old UI.

## Verification
- To be written after task 21: contract tests per command (request -> response shape from the inventory), WebSocket streaming test with the fake runner, `cargo test --workspace`, `cargo clippy`. The real frontend against the server is checked with headless Chrome.

## Definition of Done
- Every "missing" row of the protocol table is implemented or explicitly marked not applicable; tests pass; docs/CHANGELOG/version; index + `HANDOFF.md` updated.
