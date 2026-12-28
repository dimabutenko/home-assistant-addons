# 08 — Change the email in the panel

## Goal
With `autologin: true` a user changes their email in Vikunja's own settings page, although they do not know their generated password.

## Scope
In: `PUT /api/v2/user/settings/email` and `POST /api/v1/user/settings/email` through ingress goes to `ha_users.py`, which puts in the password of the account of this Home Assistant user (`X-Remote-User-Id`) and forwards the request with the caller's token. The password field may stay empty. Version 0.3.1.

Out: other actions that ask for the password, the listener on 8100 (still refuses `user/settings`), `autologin: false` (request unchanged).

## Verification
- `python tests/test_addon.py`.
- Native run with the official Vikunja v2.9.1 binary, `run.sh` and nginx: the change in the browser form with an empty password; another account is not affected.

## Definition of Done
- [x] Code, tests, docs, version 0.3.1 committed and pushed (approved by the user).
