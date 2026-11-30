# 25b — New UI, step 4b: install and jobs dialog (draft)

> Draft; refine with `new-task` when it is started (after 25a). Needs 19 (build history API, DONE) and 25a.

## Goal
From the device page and the dashboard the user can build a device's firmware and get it onto the board: an Install dialog (download `.bin`, flash from the browser with Web Serial), a jobs/build dialog with live log and the device's build history, and the bottom "more" menu.

## Scope (to be detailed)
- API client already has `startBuild(yaml, device)`, `deviceBuilds`, `jobLog`, `deleteJob`, `firmwareUrl`, `watchJob`; 25b builds the UI on them.
- Install dialog ("How do you want to install the firmware?"): *Download firmware* and *Plug into this computer* (Web Serial with `esptool-js` from npm, port of `ui/lib/flash.js`); "On the network" is dropped.
- Jobs dialog: live log through `watchJob` (ANSI colours), status, cancel when supported, history list from `deviceBuilds` (status, time, duration, size, download, view log, delete), validation result when `startBuild` returns `invalid`, 409 busy message.
- Bottom "more" menu: Validate, Clean build files (only if a server route exists, otherwise dropped), Logs (task 20, hidden until it exists). Dashboard: Install / Build / Download firmware buttons that were hidden until now.
- Out of scope: OTA, memory analysis, device logs (20).

## Constraints
- Same rules as 25a. `esptool-js` is a new dependency: record the exact version in `HANDOFF.md`. Real flashing cannot be verified without hardware: say so.

## Verification
- `ng build`, `ng test` (log/ANSI helpers, dialog states with a fake API), headless Chrome with a fake runner or a stored build; real build, Docker and Web Serial reported as not verified.

## Definition of Done
- [ ] As scoped; docs, CHANGELOG, version bump; `00-index.md` and `HANDOFF.md` updated (next: 25c).
