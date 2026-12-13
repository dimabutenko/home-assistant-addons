# 15: Page "Sensors": which Home Assistant entities the add-on uses

## Goal
The user picks entities of Home Assistant on a page of their own; everywhere else the add-on offers only these.

## Request (user, 2026-12-13)
A page where the sensors are picked from Home Assistant; further on the add-on works only with the picked ones.
Filters for that page are to be thought out later.

## Scope
- A page in the Angular front end (needs the page shell of task 10): all entities, search, mark and unmark.
- The picked list is stored in `/data` (with a migration that is safe to repeat and keeps a backup).
- The sensor field of the editor (and any other place where an entity is chosen) lists only the picked ones.

## Constraints
- Effects already bound to an entity that is not picked keep working.
- To agree with the user before starting: the filters; what the list offers while nothing is picked; whether the
  entities of the ready effects and of existing bindings are picked from the start.

## Agreed (user, 2026-12-13)
- Two lists on the page: the picked entities are shown at once, apart, and are not repeated in the list to pick from.
  Desktop: two panels side by side (as in Total Commander), add from the left one into the right one.
- Filters: by area and by domain, besides the search.
- Nothing picked: the sensor field of the editor offers nothing.
- The entities already used by the effects of the Library are picked at the start.

- Added during the work (user): sorting by values, to see the ranges and how often a sensor changes; filters for peaks.

## Done in 1.1.0
- `GET api/sensors/stats`: a day of history of all entities (25 MB, 7.5 s from the PC), summarised, kept 10 minutes.
- `app/picked.py` (`/data/picked.json`, a new file: nothing existing is rewritten, so no backup), `GET|POST
  api/sensors/picked`; `api/ha/entities` also gives the area (a template of Home Assistant, the REST API has no list of
  areas). Page `web/src/app/picker.*`; the sensor field offers only picked entities. No new dependencies.
- Run: all `tests/test_*.py` (new `test_picked.py`) and `edge_cases.py`; `ng build`; local add-on with the real Home
  Assistant (read only) in headless Edge at 1280 and 390 px: add, remove, scroll, filters, the editor's field with two and
  with no entities picked. 1540 entities, 6 areas, 12 picked from the ready effects. The day statistics, the peak filter,
  the small charts and every sort
  order, the same way.
- Not run: ingress, Docker, a real phone, the areas through the Supervisor proxy, the `/data` of the real add-on.

## Verification
- `tests/test_*.py`; Angular build; local add-on with the real entities (read only), desktop and phone width.

## Definition of Done
- The user picks entities on the page and sees only these in the editor; CHANGELOG, index and `HANDOFF.md` updated.

Accepted by the user on 2026-12-13.
