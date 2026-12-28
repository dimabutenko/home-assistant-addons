# 88 — Details of a component in the panel

**Goal:** what only the Alloy UI shows about a component is in the side panel of our page: why it is unhealthy, its
arguments in effect, exports and debug info.

## Scope
`web/`: read `GET /api/v0/web/components/<id>` for the opened component and show it. `DOCS.md`.

## Constraints
Read-only, only `GET /api/v0/web/...`. Read the shape of the answer in the source of Alloy v1.23.0 and from a running one,
do not guess it. Secrets must show as Alloy masks them. No new dependency.

## Verification
A test of the model on a recorded answer; `npm test`, `npm run build`; in a browser, a healthy and an unhealthy component.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28)
- **In the running Alloy** in the side panel (`web/src/detail.ts`, model `web/src/model/detail.ts`), under the form or the
  text; not shown while a text is edited or input is unsaved. A `loki.process` or relabel component shows it in the panel of
  **Settings**. No new dependency (`MatExpansionModule` of `@angular/material`), no version change.
- Shape: `syntax/encoding/alloyjson` and `internal/component/component_provider.go` of Alloy v1.23.0 (patched source) and
  answers recorded from it. Alloy leaves out values equal to their defaults, and sends a secret as `(secret)`.
- `npm test`: 221 passed, 2 skipped, 0 failed. `npm run build` passed.
- Windows: headless Edge through a Python proxy with the nginx CSP (not nginx), the local patched Alloy, a `local.file` whose
  file was removed (unhealthy) and `loki.source.file`, `loki.write`, `loki.process` (healthy); light, dark, 420 px. The only
  console error was the proxy's missing `/favicon.ico`.
- Not run: `go vet`/`go test` (backend unchanged), the Docker image, HA. The user has not seen the panel.
