# 15 — Create sources, processing and output, and connect them

**Goal:** a pipeline can be built from nothing, in any order.

## Scope
- Create `loki.source.journal`, `loki.source.syslog`, `loki.source.api`, `loki.process`, `loki.write` with their forms.
- Edit their settings; connect and disconnect (`forward_to`, `relabel_rules`) from the component graph.
- Mark a chain that does not reach a `loki.write` ("sends nowhere").
- Split into two tasks at the start if it does not fit one session: forms and creation, then connections.

## Facts
Required (Alloy 1.23.0, `validate` and a load on Windows, 2026-12-25): `forward_to` for sources and `loki.process` (may be `[]`);
a `listener` block for syslog; at least one `endpoint` for `loki.write`. The full field list of each type comes from the
reference pages of v1.23.0; what has no field type yet is shown as text and kept.
The add-on publishes only port 3500: the form warns that a new listener port is not reachable from the network.

## Constraints
A new type is added to the **Add block** list by `create` in its declaration (task 14). Connecting rules to a source that has
others disconnects the old ones and keeps their component.
A new type is a class declaration, no new form code. Secrets (passwords, tokens of an endpoint) are never filled in by
defaults or written to logs.

## Verification
Model and Go tests; headless Edge: build journal -> process -> write from an empty folder against a local Alloy.

## Definition of Done
Checks green, committed; the user has seen it.
