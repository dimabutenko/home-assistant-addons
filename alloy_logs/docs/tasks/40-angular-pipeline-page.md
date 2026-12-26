# 40 — Angular front end: the pipeline page, read-only

**Goal:** the component graph of `web/` shows what the React page shows, without editing.

## Scope
- `web/`: `@foblex/flow` 19.5.0 and `@dagrejs/dagre` 3.1.5 (`ARCHITECTURE.md`, "Component graph"). Start from
  `docs/tasks/39-spike/foblex/look/` (it imports `../../src/tooltip.ts`); take over the code and the look, not the
  made-up data. Import only from `ui/src/model/`, not from the spike.
- Cards, lines, background, minimap, toolbar with the direction switch (top to bottom by default) and legend as in
  `look/`. Own arrow marker, never the library's (CSP).
- Data: `api/pipeline`, `../api/v0/web/components` (health), `../metrics` every 5 s while the page is visible. New
  counters and health do not move the layout or the focus; other components or lines fit the view again, in the chosen
  direction.
- One tooltip for tiles, lines and the `?` marks: hover, keyboard focus, tap; closes on Escape, a tap elsewhere and when
  the view moves.
- The banners of `App.tsx` (load error, stale, file errors), top bar with the current component.
- Click or Enter on a tile: a side panel with the text of the component, read-only. Route `#/process/<id>` and
  `#/rules/<id>` show "not ported yet" with a link back.
- A line shows its hint only. No drag or keyboard connecting. Out: connect, disconnect, add, delete, forms, saving (the next task); stage and rules pages.

## Constraints
No change to the released add-on. Hints and texts come from `ui/src/model/`. CSP and nginx lines as in `ARCHITECTURE.md`.

## Verification
`cd web && npm run build`; `cd ui && npm test && npm run build`. Headless Edge through nginx with the CSP against the
backend and a copy of configs (extend `39-spike/check.mjs`): no violation, light and dark, both directions, mouse, keyboard and touch.

## Definition of Done
The checks pass, the user has seen the page, index and handoff updated.

## As built (2026-12-26)
- `web/src/`: `app.ts` (top bar, banners, routes), `graph.ts`, `details.ts` (side panel), `tooltip.ts`, `data.ts`.
- `api/pipeline` and the health are read every 5 s too, not only the counters: without it nothing could change the view.
- New components or lines make a new `app-graph`: the view is fitted, the keyboard position in the canvas is lost.
- Each card has a `?` mark (not in `look/`): a tap on a tile opens the panel, so touch needs another way to the tooltip.
- The library keys for connecting, moving and deleting are empty lists, the connectors are disabled.
- The new check is `docs/tasks/40-check/` (from `39-spike/foblex/check.mjs`, not from `39-spike/check.mjs`, which drives
  the unused `ngx-vflow` variant).

## Verification results
Windows: `web` build (854 kB, 192 kB transferred); `ui` 111 tests and build; `tests/test_addon.py`. `40-check` in
headless Edge through nginx with the CSP, the backend and a copy of the made-up configs of `39-spike`, light and dark:
both directions, mouse, keyboard, emulated touch at 390 px, new health, counters and files; no CSP violation; the only
console error is the missing `favicon.ico`. Not verified: a real touch device, pinch, a screen reader, a real Alloy,
the Docker build, HA ingress.
