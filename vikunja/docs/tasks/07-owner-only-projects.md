# 07 — Only the owner creates projects

## Goal
Through ingress only the owner (first visitor) creates projects. Other accounts have no personal "Inbox".

## Scope
In:
- Refused (403) at ingress for everyone but the owner: project create, duplicate, import (`/migration/`), restore from the trash, and the MCP endpoint (it has project create and duplicate tools).
- nginx `auth_request` to `ha_users.py` (`GET /_owner`, identity from `X-Remote-User-Id`).
- The "Inbox" of an account other than the owner's is deleted (trash, then permanently) after the account is created, only while it has no tasks.
- `autologin: false`: no restriction (normal Vikunja login).

Out: the API listener on 8100 (unchanged), hiding buttons in the frontend, saved filters.

## Verification
- `python tests/test_addon.py`.
- Native run with the official Vikunja v2.9.1 binary, `run.sh` and nginx: owner and second user against every refused route.

## Definition of Done
- [x] Code, tests, docs committed (part of the unreleased 0.3.0).
- [x] `ARCHITECTURE.md`, `HANDOFF.md`, `00-index.md` updated.
