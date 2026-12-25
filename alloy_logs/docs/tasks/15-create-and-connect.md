# 15 — Create sources, processing and output, with forms

**Goal:** the blocks of a log pipeline can be created and their settings edited.

## Scope
- Create `loki.source.journal`, `loki.source.syslog`, `loki.source.api`, `loki.process`, `loki.write` with their forms.
- Forms of nested blocks: `listener` (syslog), `http` (api), `endpoint` and `basic_auth` (write); add and remove them.
- **Settings** of a saved component from its side panel; **Add stage** on an empty stage page.
- A warning for a listener port that is not the published 3500/tcp.
- Release 0.11.0. Connections are task 18: `forward_to` and `relabel_rules` are typed as expressions here.

## Facts
Alloy 1.23.0 (`validate` and a load on Windows, 2026-12-25): `forward_to` is required for sources and `loki.process` (may be
`[]`), at least one `endpoint` for `loki.write`; `address` of a `listener` and `url` of an `endpoint` are required (reference
pages of v1.23.0). The same pages call `listener` optional for syslog; the form asks for one, check `validate` without it.

## Constraints
A type or nested block is a declaration, no new form code. No fields for `password` or `bearer_token` (`password_file` only):
a secret never comes into a form or a default. What has no field is shown as text and kept byte for byte.

## Verification
Model tests, `npm test`, `npm run build`, `go test`, `tests/test_addon.py`; headless Edge against a local Alloy: create
journal -> process -> write from an empty folder, edit an endpoint.

## Definition of Done
Checks green, committed; the user has seen it.
