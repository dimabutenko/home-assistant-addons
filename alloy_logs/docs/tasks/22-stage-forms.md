# 22 — Forms for the processing stages, part 1

**Goal:** a stage of `loki.process` is edited in a form, not as text (user request).

## Scope
- Forms for `match`, `replace`, `static_labels`, `template`, `labels`, `regex`, `label_drop`, `multiline`,
  `structured_metadata` (the types in the user's files).
- A click on such a stage opens the form, with **Code** to see the text and **Settings** to go back.
- **New stage:** the types by group, then the form; **empty** (code) stays.
- A map attribute is a table of names and values.
- The other stage types stay text; their forms are a later task.

## Constraints
No second form or save flow: stage declarations get `fields`, the rules' form components do the rest. A form keeps the layout
of a list or map that has one item per line.

## Verification
`npm test`, `npm run build`, `tests/test_addon.py`; every new form filled and loaded with Alloy 1.23.0; headless Edge behind the
CSP: open, save, Code and back, new stage, map rows.

## Definition of Done
Checks green, committed (0.16.0); the user has seen it.
