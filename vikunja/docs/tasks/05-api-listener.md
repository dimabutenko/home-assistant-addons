# 05 — Internal API listener (API tokens only)

## Goal
Other add-ons and Home Assistant can create and read tasks in Vikunja over the internal add-on network with a Vikunja API token, without ingress and without the auto sign-in; the listener is unreachable from outside the Supervisor network and refuses anything that is not a bearer-token request.

## Scope
In:
- A second nginx `server` in `nginx.conf` on a fixed internal port (proposal 8100; record the choice), no published `ports:` entry in `config.yaml`. Callers use `http://<addon-hostname>:8100/api/v2/...` with `Authorization: Bearer <token>`.
- Requests without an `Authorization: Bearer` header are rejected (401/403) before reaching Vikunja; no `sub_filter`, no auto sign-in injection, no `/_autologin` on this listener. Decide whether to also restrict the paths (for example only `/api/v1|v2/` and not the login or registration endpoints) and document the choice.
- Verify what an API token can do in v2.9.1 (create a token in the UI as the auto sign-in user; create a task and a project through the API with the token; the endpoint is not yet exercised, see `ARCHITECTURE.md`). Record the exact endpoints and token permission set that are enough to create a task.
- `DOCS.md`: how to create the token, the URL for callers, a `rest_command` example for Home Assistant (no real tokens or addresses). `CHANGELOG.md` entry and version bump (0.2.0) when the behaviour changes; tests in `tests/test_addon.py` for the nginx config (`nginx -t`) and the rejection rules.
- Native check as in task 02 (`HANDOFF.md`): run `run.sh` + nginx, call the listener with and without a token.
Out: webhooks/notifications from Vikunja to Home Assistant, any change to the ingress listener behaviour, changes on the real Home Assistant (the user installs the new version).

## Constraints
- Rules of the root `CLAUDE.md`, `.claude/rules/addon-manifest.md`, `vikunja/CLAUDE.md`. Never push without explicit approval.
- Minimal privileges: no host network, no published port, no new runtime package without a line in `HANDOFF.md`.
- The token never appears in the repo, logs or the chat.
- Task 04 must be DONE first (a built image on the real instance), so that changes are checked against a known-good release.

## Verification
- `python tests/test_addon.py` from `vikunja/` passes with the new tests.
- `addon-check` on `vikunja`: all rows pass.
- Native run: without a token the listener returns 401/403; with a token a task is created and read back; the ingress listener is unchanged (`spike/autologin-check.mjs` still passes).
- Cannot run here: Docker, Home Assistant, a call from another add-on (done by the user after the install).

## Definition of Done
- [x] Listener, docs, tests, version bump and CHANGELOG committed.
- [x] Endpoints and token permissions recorded.
- [x] `docs/tasks/00-index.md` and `HANDOFF.md` updated.
