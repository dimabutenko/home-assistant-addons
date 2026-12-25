# 14 — Create label rules from the component graph

**Goal:** "+ Add block" on the component graph, then the type (only label rules in this task), creates a `loki.relabel`, either unconnected (`forward_to = []`) or used by a
source (`relabel_rules`).

## Scope
- Backend: the save can create a file (`<name>.<label>.alloy`); it must not exist, same name checks, `alloy validate`, reload,
  and removal of the new file if the reload fails. Connecting to a source in another file changes two files, so the save takes
  a list of files and applies all of them or none.
- UI: the create form (generic block form plus label), optional source; a source that already has rules is disconnected
  from them and says so; the old component is not deleted.

## Constraints
Creation and connection are one save and one diff. Labels: an Alloy identifier, unique for the component name. An existing file
is never overwritten.

## Verification
Go tests for create, rollback and two files; `go vet`, `go test`, `npm test`, `npm run build`, `tests/test_addon.py`; headless
Edge: create unconnected, create with a source.

## Definition of Done
Checks green, committed; the user has seen it.
