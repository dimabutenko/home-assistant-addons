# 12 — Label rules page: rule tiles and a form

**Goal:** a click on a label rules card opens a page `#/rules/<id>` with the rules as tiles in order; a rule is edited in a form.

## Scope
Read `ARCHITECTURE.md`, "Stage 3". Separate commits, refactoring first and without behaviour change:
1. Backend: common `Node` struct; components get `args` and `rules` (with comments) for `loki.relabel`, `discovery.relabel`,
   `prometheus.relabel`.
2. Model: `Block`, `Field` and the registry; `stage.ts`, `templates.ts` and `kinds.ts` move onto them. Existing tests stay.
3. UI: generic block form; rules page with tiles, form in the side panel, component settings (`forward_to`, cache size) on top,
   the existing diff and save.

## Rule
Fields: `action` (`replace`), `source_labels`, `separator` (`;`), `regex` (`(.*)`), `target_label`, `replacement` (`$1`),
`modulus`, and the comment. All are always shown; those the action does not allow are off and say why; defaults are
placeholders. Allowed fields per action: `Validate()` in `internal/component/common/relabel/relabel.go` of Alloy v1.23.0.
The cache settings of each component: its reference page of the same version.

## Constraints
No new dependencies. CSP `default-src 'self'`. Editing one rule leaves every other byte of the file as it was. A component
must not branch on a type name. Version 0.7.0 with its CHANGELOG entry.

## Verification
Model tests: every action, unchanged bytes (CRLF, Cyrillic, comments), an expression value. `go vet`, `go test`, `npm test`,
`npm run build`, `tests/test_addon.py`; headless Edge behind the CSP against a local Alloy: edit a rule and save.

## Definition of Done
Checks green, committed; the user has seen a screenshot.
