# 06 — One Vikunja account per Home Assistant user

## Goal
With `autologin: true` every Home Assistant user who opens the panel is signed in to their own Vikunja account, created on that first visit. The first one is the owner; everyone after reads the shared project.

## Scope
In:
- `ha_users.py` (Python 3, stdlib) on `127.0.0.1:3457` behind `POST /_autologin`; identity from the ingress headers `X-Remote-User-Id`, `-Name`, `-Display-Name`.
- First visitor = owner. Fresh install: account named after the Home Assistant login. Existing install (`/data/autologin`): the existing account is renamed, so its projects, tasks, bot users and API tokens stay. No option to name the owner.
- Later visitors: own account, read access (permission 0) to the project of the new option `shared_project_id` (default 1, 0 = none).
- Display name follows Home Assistant.
- Injected script: ask the server who the visitor is; a different person in the same browser never keeps the previous session.
- Login rate limit 60 per minute (all logins come from one address).

Out: non-admin Home Assistant users (`panel_admin` stays `true`), Vikunja instance admin (licensed feature upstream), cleanup of accounts of removed Home Assistant users.

## Constraints
- Passwords only in `/data` (mode 600), never in logs. No new add-on privileges. New runtime package: `python3`.
- The API listener on 8100 does not change.

## Verification
- `python tests/test_addon.py`.
- Native run with the official Vikunja v2.9.1 binary, `run.sh` and nginx: fresh data, data of 0.2.4, two users, browser switch.
- Not possible here: Docker, real ingress, Home Assistant.

## Definition of Done
- [x] Code, tests, docs, version 0.3.0 committed.
- [x] `ARCHITECTURE.md`, `HANDOFF.md`, `00-index.md` updated.
