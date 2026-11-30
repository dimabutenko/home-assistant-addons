# 25 — New UI, step 4: device page, install, jobs, secrets, settings (Angular Material; split into 25a-25c when started)

> **Status: TODO, too large for one session: split into 25a-25c with `new-task` when it is started** (after 17, 22, 23, 24 and 19). Structure reference: `docs/UI_PARITY.md` and the prototype `docs/ui-prototype/src/app/editor.ts` (the user liked the accordion navigator; tune sizes per the design rules of task 22). Captured reference screens (2026-11-30): editor in three layouts (components only / split / YAML only), WiFi form, "Add configuration" dialog, "How do you want to install the firmware?" dialog, bottom "more" menu (Analyze memory, Clean build files, Validate, Logs).

## Goal
Everything the old single-page builder does is available in the new UI inside the ESPHome-style structure, so the old UI can be removed (task 26).

## Suggested split
- **25a — Device page:** route `#/device/<id>`; left **Device navigator** with exclusive accordions *Core configuration / Components / Automations (empty until 15 returns)*, tiles with icon, title and subtitle (from the document's top-level sections via `POST /api/parse`), group headers per component kind, an "Add configuration" / "Add component" dialog fed by `GET /api/components` (stubs greyed, counts, search, category list as in the reference "Choose components" dialog); middle **form panel** generated from the component JSON Schema with Material form fields (port `ui/lib/model.js` to TypeScript with its tests: schema -> field model, model -> YAML, diagnostic path -> field, used pins, secret pickers from task 14); right **YAML pane** (CodeMirror 6 from npm in a thin Angular component, diagnostics from `/api/validate`, `!secret` autocomplete as in tasks 13/14); layouts *components only / split / YAML only* with the state in the hash query; Save (`Ctrl+S`), unsaved-changes dialog, section highlight in the YAML for the selected tile; "Delete section" with confirm.
- **25b — Install and jobs:** install dialog with the methods we have (download `.bin`; flash from the browser with Web Serial: port `ui/lib/flash.js` to TypeScript with `esptool-js` from npm), progress and log view (ANSI colours), jobs/build dialog fed by build history (task 19), cancel, validation result dialog, the bottom "more" menu (Validate, Clean build files, Logs once task 20 exists). **Dropped:** "On the network"/OTA, memory analysis.
- **25c — Secrets page and settings:** secrets dialog/page (behaviour of tasks 12/14: masked view, quick add, raw edit with Show values), settings (theme, default view), About.
- The logs dialog (device logs) follows task 20.

## Constraints
- Secret values are never logged or shown unmasked outside the explicit raw editor; nothing sensitive in `localStorage`; peer guard unchanged; relative URLs; ESPHome branding not used; schemas stay the single source of truth.
- Design rules of task 22 apply. Pure logic is ported to TypeScript with the old tests ported alongside; no logic is left only in components.
- Each sub-task fits one session and ends with a working add-on (old UI still present until 26).

## Verification / Definition of Done
- To be written per sub-task. Overall: every "keep/adapt" row of `UI_PARITY.md` for these screens is ticked honestly or explicitly deferred; headless-Chrome scripted checks per screen; real Web Serial flashing and real ingress reported as not verified until the user confirms.
