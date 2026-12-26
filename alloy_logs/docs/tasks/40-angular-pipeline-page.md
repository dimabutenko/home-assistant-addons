# 40 — Angular front end: the pipeline page, read-only

**Goal:** the component graph of `web/` shows what the React page shows, without editing.

## Scope
- `web/`: `ngx-vflow` 3.0.1 and `@dagrejs/dagre` 3.1.5 (`ARCHITECTURE.md`, "Component graph"), `patch.mjs` as `prebuild`.
  Start from `docs/tasks/39-spike/`; take over the code, not the made-up data.
- Tiles as `ui/src/ComponentGraph.tsx`: kind colour and icon, title, label, "sends nowhere", health, rate, count.
- Data: `api/pipeline`, `../api/v0/web/components` (health), `../metrics` every 5 s while the page is visible. New
  counters and health do not move the layout or the focus; other components or lines fit the view again.
- One tooltip for tiles, lines and the `?` marks: hover, keyboard focus, tap; closes on Escape, a tap elsewhere and when
  the view moves.
- Legend, "Fit view", the banners of `App.tsx` (load error, stale, file errors), top bar with the current component.
- Click or Enter on a tile: a side panel with the text of the component, read-only. Route `#/process/<id>` and
  `#/rules/<id>` show "not ported yet" with a link back.
- A line shows its hint only. Out: connect, disconnect, add, delete, forms, saving (the next task); stage and rules pages.

## Constraints
No change to the released add-on. Hints and texts come from `ui/src/model/`. CSP and nginx lines as in `ARCHITECTURE.md`.

## Verification
`cd web && npm run build`; `cd ui && npm test && npm run build`. Headless Edge through nginx with the CSP against the
backend and a copy of configs (extend `39-spike/check.mjs`): no violation, light and dark, mouse, keyboard and touch.

## Definition of Done
The checks pass, the user has seen the page, index and handoff updated.
