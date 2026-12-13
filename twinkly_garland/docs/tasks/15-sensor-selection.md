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

## Verification
- `tests/test_*.py`; Angular build; local add-on with the real entities (read only), desktop and phone width.

## Definition of Done
- The user picks entities on the page and sees only these in the editor; CHANGELOG, index and `HANDOFF.md` updated.
