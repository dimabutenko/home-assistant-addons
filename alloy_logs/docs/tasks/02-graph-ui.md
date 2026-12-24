# 02 — UI: component and stage graphs
**Goal:** `/pipeline/`: component graph with health; a page per `loki.process` with the ordered stage chain, `stage.match` as frames;
comment and source text of the clicked element.
**Scope:** `ui/`.
**Constraints:** read-only; relative URLs; works under CSP `default-src 'self'`; model separate from React.
**Verification:** `npm test`, `npm run build`, a browser run behind a path prefix.
**Definition of Done:** the real pipeline is shown without console errors.
