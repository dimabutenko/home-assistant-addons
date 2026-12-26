# 39 — Angular front end: spike of the component graph

**Goal:** decide how the pipeline graph is drawn in Angular.

## Scope
- Compare Angular node graph libraries (for example `ngx-vflow`, `@foblex/flow`) and own drawing (SVG and HTML over
  the `dagre` layout that is used today). Check current versions, licences and Angular support at the time.
- What `ui/src/ComponentGraph.tsx` does today must be possible: custom tiles with tooltips, left-to-right layout, fit
  to view, pan and zoom, animated or styled lines of two kinds, connecting by drag with a validity check, click,
  hover and keyboard focus on lines, legend panel.
- A throwaway prototype of the chosen way with the component list of a real-sized config, behind the CSP of task 38.
  It stays under `docs/tasks/39-spike/`.
- Out: the production page (task 40, written after this spike).

## Constraints
No change to the released add-on. A new dependency is recorded in `ARCHITECTURE.md` with its licence and size.

## Verification
The prototype runs in headless Edge with the CSP without violations; each point of the list is marked works, partly or
missing.

## Definition of Done
The decision and the reasons are in `ARCHITECTURE.md`, the user has seen the prototype, the spec of task 40 is
written; index and handoff updated.
