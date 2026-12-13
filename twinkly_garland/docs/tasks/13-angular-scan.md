# 13: Angular Material: Scan

## Goal
The position scan works in the new front end.

## Scope
- The screen of `scan.js`. The logic in `scanlib.js` / `scanworker.js` is reused, not rewritten.

## Constraints
- As in task 09. The camera needs a secure context: check it through HA ingress.

## Verification
- Local run with synthetic photos (same result as the old page); a real camera scan by the user.

## Definition of Done
- The user has made a scan with the new screen; index and `HANDOFF.md` updated.

## Done in 0.65.0 (2026-12-13), waiting for the user's real scan
- The camera and scan logic was inside `scan.js`, not only in `scanlib.js`: it moved to `app/static/scanrun.js`, shared by
  both pages; `scan.js` keeps the old screen. The new screen is `web/src/app/scan.*`, the scripts load on first visit.
- Scripts and page talk through globals (`SC`; the page provides `T`, `api`, `send`, `toast`, `scanStatus`, `renderScan`).
  They go away with task 14 only if the logic is moved into the Angular build.
- Local run (made-up garland of 60 LEDs, made-up camera, headless Edge): old and new page give the same layout, photo by
  photo and video; apply, restore, send photos, camera check, light test, cancel, leaving during a scan; en 1280, ru 390.

## Accepted
2026-12-13: the user accepted the screen **without** a scan on a real phone and garland (not checked on a real device).
