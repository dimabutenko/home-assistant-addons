# 24 — ESPHome-style UI: screen-by-screen parity and removal of the old UI (draft, concrete after task 21)

## Goal
Every screen and flow in `docs/UI_PARITY.md` marked "keep" or "adapt" behaves like the reference (dashboard, new-device wizard, editor with component/board browser, install and flash, logs, secrets, settings), and the old `ui/` single page is removed.

## Scope (to be made concrete by task 21; split into several tasks, one or two screens each)
- One sub-task per group of screens from the inventory, each with a side-by-side check against the reference (user-provided screenshots/notes) and a parity checklist in `UI_PARITY.md`.
- Web Serial flashing and the secrets editor adapted into the copied UI's install/secrets screens (existing logic from `ui/lib/flash.js` and tasks 12/14 reused).
- Remove the old UI, `ui/vendor/codemirror*` if unused, and the fallback path; update Dockerfile, CI filter, README, CHANGELOG, version.

## Constraints
- No regressions in secrets handling (values never logged or shown unmasked outside the editor), the peer guard, relative URLs.
- Each sub-task fits one session; parity items not reachable (needs ESPHome-only features) stay marked "dropped" with the reason.

## Verification
- Per sub-task: headless-Chrome scripted checks of the screen, unit tests for pure parts, the checklist ticked honestly; real Home Assistant ingress is reported as unverified until the user confirms.

## Definition of Done
- All "keep/adapt" rows ticked or explicitly deferred with a reason; the old UI removed; docs/CHANGELOG/version; index + `HANDOFF.md` updated.
