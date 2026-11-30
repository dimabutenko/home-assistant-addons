# 15e — UI support for filters, automations and expressions (DRAFT, depends on tasks 21-24)

> **Status: draft.** Which UI this lands in (the current `ui/` or the ESPHome-style front end of tasks 22-24) is decided by task 21. Refine this file after 21 and before implementing; if 22-24 replace `ui/`, port the pure helpers instead of extending `ui/app.js`.

## Goal
Make the features of 15a-15d usable without reading docs: completion and validation hints in the YAML editor, and simple forms for the common cases.

## Scope (to be confirmed after task 21)
- **Editor completion** (the `setCompletions` hook of task 13): after `filters:` offer the catalog filter keys from `GET /api/filters`; under `on_press:`/`on_value:`/... offer `then:`; after `- ` inside `then:` offer the action keys from `GET /api/actions` and, after `switch.turn_on:` etc., the ids of switches in the current document; same for conditions. Pure functions with `node --test` tests, like `secretCompletion`.
- **Diagnostics:** the engine's paths (`...filters[i]`, `...on_press.then[j]`, expression column) map to the right line in the editor through the existing `yamlpos.js` (block style only; flow style `{window_size: 5}` counts as one line).
- **Forms (visual mode):** a "Filters" list per numeric sensor (add from catalog, reorder, remove, per-filter fields from the filter's `config`), and a read-only "Automations" summary with an "Edit in code" jump. A full visual automation editor stays out of scope.
- The UI knows no filter, trigger or action by name; it reads the catalog endpoints (same rule as components).
- Docs: `ARCHITECTURE.md` UI section, README, CHANGELOG.
- **Out of scope:** drag-and-drop flow editor, expression editor with live evaluation.

## Constraints
- Relative URLs (ingress), no new dependency without a HANDOFF note, nothing stored in `localStorage` that is not a view preference.

## Verification
- `cd ui && node --test test/` (or the equivalent of the new front end) and `node --check` on every `.js`; a headless-Chrome check as in task 14 if available; say honestly what was not looked at by a human.

## Definition of Done
- Completion, diagnostics mapping and the filters form work on the agreed UI, tests pass, docs/CHANGELOG/version updated, `00-index.md` + `HANDOFF.md` updated.
