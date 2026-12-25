# 17 — Explain what is what: hints

**Goal:** a user who does not know Alloy understands every element of the graph page from a tooltip next to it.

## Scope
Wherever it is possible, a short plain-language hint:
- component cards and the **Add block** list: what the type does;
- lines and the legend: a solid line carries log lines, a dashed one means "takes the rules of";
- every form field and every rule `action`: what it does and what the default means;
- the source text of a component: what an attribute or reference is, e.g. `relabel_rules = loki.relabel.push.rules` (type, name,
  what is taken) and `forward_to` (where the lines go; `[]` on a rules block whose rules a source applies itself);
- stages, rules, buttons and the pending-changes banner.

## Constraints
- The texts belong to the declarations of types, fields and actions (model classes), one place each; no branching on type names in
  the UI and no copied texts. A new type brings its hints with it (task 15).
- One tooltip component. It works with mouse, keyboard and touch, and under the CSP `default-src 'self'`.
- Facts about Alloy come from the v1.23.0 reference pages. The texts are English, like the rest of the UI.

## Verification
Model test: every declared type, field and action has a hint. `npm test`, `npm run build`, `tests/test_addon.py`; headless Edge:
hover, focus and a narrow window.

## Definition of Done
Checks green, committed; the user has seen it and understands the page.
