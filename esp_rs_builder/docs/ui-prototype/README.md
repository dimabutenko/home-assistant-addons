# UI prototype (reference only)

Sources of the Angular + Angular Material prototype the user reviewed on 2026-11-30 (dashboard, editor with navigator accordions / form panel / YAML pane, "Add configuration" dialog). It is **not** a project: no `package.json`, no build. It was generated with `ng new` (Angular 22.3, Material 22, TypeScript 6, standalone components, SCSS, Material 3 theme `cyan`/`azure`, dark) in a scratchpad and then edited.

Use it as the visual starting point for task 22 (`web/`): port the components, apply the design rules of that task (the prototype has the known size/border inconsistencies listed in `HANDOFF.md`), then delete this folder in task 26.

Query parameters used for review: `?page=dashboard|editor&open=core|components|automations&section=<key>&layout=form|split|yaml&dialog=add`.
