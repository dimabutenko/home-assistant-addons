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
- [ ] Checks green, results written here.
- [ ] `00-index.md` and `HANDOFF.md` updated.
