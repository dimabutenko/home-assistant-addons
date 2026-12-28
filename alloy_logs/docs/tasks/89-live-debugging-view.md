# 89 — Live debugging of any component

**Goal:** the live debugging of any component can be watched on our page, not only the debugger of a `loki.process`.

## Scope
`web/`: a view reading `GET /api/v0/web/debug/<id>`, opened from the component panel. `DOCS.md`.

## Constraints
After 88. The stream runs only while the view is open; lines stay in the browser memory with a limit. With the add-on
option `live_debugging` off the view says so. No new dependency.

## Verification
`npm test`, `npm run build`; in a browser with the patched Alloy: a source, a relabel and a write component.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28)
- Page `#/live/<id>` (`web/src/live.ts`, model `web/src/model/live.ts`): newest first, Stop/Start, Clear, filter, 500
  messages and 2 M characters at most. Linked from **In the running Alloy** of the panel. No new dependency, no version change.
- **Write components have no live debugging** in Alloy 1.23.0 (`loki.write` does not implement it): the panel says so, the
  page by its address shows the answer of Alloy.
- `npm test`: 224 passed, 2 skipped, 0 failed. `npm run build` passed.
- Windows: headless Edge, the local patched Alloy behind the repository `nginx.conf` (real nginx), made-up lines,
  `loki.source.api`, `loki.relabel`, `loki.write`; `live_debugging` off; light, dark, 420 px. A message was on the page
  after about 0.1 s; leaving the page cancels the stream. Console: a missing `/favicon.ico` and the expected HTTP 500 of a
  refused stream.
- Not run: `go vet`/`go test` (backend unchanged), a source of the journal or syslog, a high message rate, the Docker
  image, HA. The user has not seen the page.
