# 09: Angular Material: skeleton and prototype of the editor

## Goal
The user sees one real screen built with Angular Material and accepts the look before the rest is moved.

## Decisions (user, 2026-12-13)
- Front end: Angular + Angular Material, baseline Material 3 as the library implements it. Not M3 Expressive.
- Starts after tasks 02-06.

## Scope
- Angular project (latest stable versions at the start of the task, recorded in `HANDOFF.md`), standard M3 theme, light
  and dark.
- Image build: a Node stage that builds the front end; only the built files go into the image.
- One screen against the present API: the effect editor with the preview panel, one Tune card and the sensor panel.
- Grouping as in task 08: preview panel = placement / name / garland / other actions (Delete apart); sensor panel =
  sensor / scale / reaction / on a jump / test; the scale as a table "sensor reads -> setting value".
- The old front end stays the working one; the prototype has its own address.

## Constraints
- Components and theme of the library as they are: no restyling of their insides. Own elements (preview canvas, sensor
  chart) use the theme colours and type.
- "?" = a standard icon button (24dp icon, 48dp touch area). Anything smaller is the user's decision.
- All URLs relative (HA ingress). No CDN: fonts and icons are in the image.
- English and Russian.
- The API of the add-on does not change.

## Verification
- Local run with screenshots (desktop and phone width, both themes); Angular build; all `tests/test_*.py`.
- The user tries the prototype in a browser.

## Definition of Done
- The user accepts the prototype; `HANDOFF.md` records versions and how to build and run.
