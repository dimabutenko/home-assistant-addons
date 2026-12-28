# 02: sign in with the Baby Monitor+ account

## Goal
The user enters only the account email, password, country and the emailed code; the add-on gets the camera
credentials itself.

## Scope
- Setup page in the add-on (ingress): login, code, camera choice.
- Cloud client copied unmodified from aventproxy (MIT), used only while signing in.
- Camera address found on the LAN when `camera_host` is empty.
- Result in `/data/account.json`; the bridge restarts itself and uses it.
- Version 0.3.0, documents, tests with a fake cloud.

## Constraints
- No cloud call outside the sign-in. The account password and session are not stored or logged.
- The ingress server accepts only the Supervisor's ingress proxy (the add-on uses the host network).
- Configurations with manually entered keys keep working.

## Verification
`python avent_local/tests/test_addon.py`, `addon-check`. A real sign-in needs the user (password, emailed code).

## Definition of Done
Tests green, committed, not pushed. The real sign-in is reported as not verified until the user ran it.
