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
- [ ] Checks green, results written here.
- [ ] `00-index.md` and `HANDOFF.md` updated.
