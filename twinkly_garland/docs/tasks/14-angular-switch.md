# 14: Angular Material: switch over and remove the old front end

## Goal
The add-on serves only the new front end.

## Scope
- The new front end at the main address; `app/static` of the old one and its tests removed; README, CHANGELOG, version;
  the CI path filter and `.claude/rules/twinkly-garland.md` if the layout changed.

## Constraints
- Only after 10-13 are DONE.

## Verification
- Image build; the add-on updated by the user; every screen opened through ingress on a computer and a phone.

## Definition of Done
- The user accepts the release; index and `HANDOFF.md` updated.

## Done in 1.0.0 (2026-12-13), waiting for the user's update
- The page is served at `/` (`index.html` with `no-cache`), `next/` redirects there.
- Removed: `index.html`, `app.js`, `wizard.js`, `scan.js`, `i18n.js`, `style.css` and 38 Russian texts only they used.
- `app/static` stays for what the new page loads as plain files: `help.js`, `ru-help.js`, `ru.js`, `scanlib.js`,
  `scanrun.js`, `scanworker.js`, `tree-mappings.png`. No old front-end tests existed apart from the text test, which now
  covers the scan scripts and `web/`. CI path filter and `.claude/rules/twinkly-garland.md`: no change needed.
- Run: all tests, `ng build`, the add-on locally under a path prefix in headless Edge (four pages, en and ru, camera
  with a fake device, scan worker, `next/` redirect). Not run: image build, HA ingress, a phone, a garland.
