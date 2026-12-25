# 18 — Connect and disconnect components

**Goal:** a pipeline can be wired from the component graph, in any order.

## Scope
- Declarations say which signal a block gives and takes (logs, metrics, targets, rules); only matching ones connect.
- One model operation that connects or disconnects and returns the file change; `NewComponent` uses it for the rules.
- Graph: drag from handle to handle; a click on a line offers **Disconnect**.
- Form: `forward_to` and `relabel_rules` become a choice list; an expression that is not such a list stays text.
- Every change: diff, then **Save**.
- Mark a logs source or processor with no path to a `loki.write` ("sends nowhere"); not rule blocks, not unknown types.

## Constraints
Only the file of the referring component is edited. Connecting rules to a source that has others disconnects the old ones
and keeps their component. Decided with the user (2026-12-25): both the graph and the list.

## Verification
Model tests; headless Edge against a local Alloy: wire journal -> process -> write, disconnect, rules to a source.

## Definition of Done
Checks green, committed; the user has seen it.
