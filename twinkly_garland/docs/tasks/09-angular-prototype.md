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

## Layout after the user's first look (2026-12-13)
The user disliked the phone layout ("Save" next to the name field, groups not visible) and accepted this scheme:
- Header: effect select, "Save" (the whole effect, only with changes), menu (rename, variations, delete, language, old page).
- Preview, garland, play and stop stay on screen; below them a tab per layer and "Whole effect".
- A group is a card with a title, no dividers inside; a setting (name, "?", sensor button, slider) is one block.
- The sensor is its own screen on a phone, a panel on the right on a wide screen, with the preview.
- "Meant for" went to the "Whole effect" tab (the scheme said menu): it is a setting of the effect.

## Second look (2026-12-13)
The user accepts the desktop layout, with these changes (they replace the lines above where they differ):
- Settings inside a card are parted by a thin line.
- The final version has no effect select in the toolbar; the garland, play and stop go there. Until the Library (task 10)
  the effect is picked in a field on the page.
- On a wide screen the sensor is a part of the page: a side panel that pushes the rest, without a preview of its own.

## Third look (2026-12-13)
- Play and stop stand next to the garland selector.
- One scroll for the page; the sensor panel is a column of it (no `mat-sidenav`, no slide-in), its title is opaque.

## Fourth look (2026-12-13)
- Phone: the layer tabs did not fit at 390 px. Chosen: tabs "1 2 3" and "Whole effect", the name of the chosen layer
  above its settings. Two columns keep the names in the tabs.

## Fifth round (user, 2026-12-13)
- Fields and selects: outline appearance.
- Sliders: a value bubble; on a computer the exact value with the mouse wheel and the arrow keys (the wheel only on the
  focused slider, so scrolling the page changes nothing).
- Phone: the sensor is a bottom sheet under the preview, not a screen of its own (replaces "Layout", "The sensor").
- Theme palette and density are chosen in the menu. The user dislikes orange; the default is azure.
- Preview: a switch between a dark and a light background; the card is as wide as the garland and centred.

## Sixth round (user, 2026-12-13)
- The button of a setting with a sensor: full width, with useful facts: the jump, the range, the value of the setting now.
- Sensor names with capitals (the friendly name).
- "Another sensor" opens a list to pick from, with search.
- "Test": it was not clear what the slider, "back to the sensor" and "test a jump" do.
- Buttons and every other text start with a capital letter, in every language.
- The preview background is a colour picker, not a dark / light switch (dim LEDs looked wrong on the light one).

## Seventh round (user, 2026-12-13)
- "Test": going back to the sensor is a reset icon button right of the slider.
- The mouse wheel over a slider changes it without a click first (replaces "only on the focused slider").
- Light or dark is chosen in the menu (default: as the system).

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
