# 19 — Complete forms for the sources

**Goal:** the parameters of our sources are compared with the Alloy documentation, and their forms get what is missing.

## Scope
- "Our" sources: the source and discovery components in the user's configuration (read it first: add-on config folder on HA,
  read-only, or the smart-home repository `instances/home/logs/alloy/`) and the types that can be created from the UI
  (`loki.source.journal`, `syslog`, `api`). List them and confirm the list with the user.
- For each one, every argument and block of its reference page at the `v1.23.0` tag of grafana/alloy, against
  `ui/src/model/component.ts` and `settingsTypes.ts`; report the gaps as a table before implementing.
- Known gaps: `loki.source.docker` and `file` have only connections; `discovery.docker` and `local.file_match` have no form;
  `api` lacks `grpc`, `journal` lacks `legacy_position`.

## Constraints
Declarations only where possible: no new form or save code per type. No fields for passwords and tokens. Facts from the
reference pages, not from memory.

## Verification
Model tests for the new declarations and hints; `alloy validate` of what the forms write; headless Edge for each form.

## Definition of Done
Checks green, committed; the user has seen it.
