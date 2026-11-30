# 25 — New UI, step 4: device page (editor), install dialog, jobs/validation dialogs, secrets and settings (split on start)

> **Status: TODO, too large for one session: split into 25a-25c with `new-task` when it is started** (after 17, 22, 23, 24 and 19). Reference screens: `pages/device`, `yaml-editor`, `codemirror-editor-element`, `unsaved-changes-dialog`, `firmware-install-dialog`, `install-method-dialog`, `firmware-jobs-dialog`, `yaml-validation-dialog`, `pages/secrets`, `components/secrets`, `settings-dialog` of the frontend `0.1.399` (`docs/UI_PARITY.md`). Reference rendering of these screens is needed (user screenshots or the local reference build described in `UI_PARITY.md`, "How to copy" step 4).

## Goal
Everything the old single-page builder does is available in the new UI inside the copied layout, so the old UI can be removed (task 26).

## Suggested split
- **25a — Device page:** route `#/device/<id>`: header with name, Save (`Ctrl+S`), unsaved-changes dot and dialog, Validate, Install; the YAML editor (existing CodeMirror bundle, task 13; Code / Split / Visual modes kept, forms reused from `ui/lib/model.js` and the schema forms), diagnostics from `/api/validate`, secret autocomplete and pickers (task 14 logic), the component/board browser as the reference's "add component" panel (stubs greyed, task 11). Reuse pure modules of `ui/lib/` by moving them to a shared place only if that does not break the old UI before task 26 (copying is acceptable until then).
- **25b — Install and jobs:** install dialog with the methods we have (download `.bin`; flash from the browser with Web Serial, reusing `ui/lib/flash.js` and `esptool-js`), progress and log in the copied ANSI log renderer, jobs/build dialog fed by build history (task 19), cancel; validation result dialog.
- **25c — Secrets page and settings:** the secrets page/dialog in the copied layout (behaviour of tasks 12/14: masked view, quick add, raw edit with Show values), settings dialog (theme, default view), About.
- Logs dialog (device logs) follows task 20.

## Constraints
- Secret values are never logged or shown unmasked outside the explicit raw editor; nothing sensitive in `localStorage`; peer guard unchanged; relative URLs; ESPHome branding never used; transcribed files keep headers.
- Each sub-task fits one session and ends with a working add-on (old UI still present until 26).

## Verification / Definition of Done
- To be written per sub-task. Overall: every "keep/adapt" row of `UI_PARITY.md` for these screens is ticked honestly or explicitly deferred; headless-Chrome scripted checks per screen; real Web Serial flashing and real ingress reported as not verified until the user confirms.
