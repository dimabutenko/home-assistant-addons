# 16: Templates apart from effects

## Goal
The Library tells apart what comes with the add-on and what the user made; the plain starting points are templates.

## Request (user, 2026-12-13)
| Group | What it is | Plays on garlands | Edit | Delete |
|---|---|---|---|---|
| Templates | starting points from the add-on, one per kind of layer, no sensors | no | no | no |
| Effects of the add-on | set up effects with sensors (`app/ready.py`) | yes | yes | yes |
| My effects | made from a template, from scratch or as a copy | yes | yes | yes |

A new effect is made from a template or from scratch.

## Scope
- After task 10 (the Library page): the three groups there, "new from a template".
- Every effect records where it comes from. Today nothing does: `seeded` in `wizard.json` only says what was offered.
- A migration of `wizard.json`, safe to repeat, with a backup.

## Constraints
- Templates are read-only: an update of the add-on may improve them and overwrites nothing of the user.
- Nothing is deleted on the switch: everything now in the Library stays an effect (the plain ones too: they take part in
  `live:random` and may be called by name from automations). Templates appear beside them.
- No button that brings back deleted effects of the add-on (user, 2026-12-13).
- To settle when starting: the group of an existing effect that was renamed or changed; how the old page shows templates.

## Verification
- `tests/test_*.py` with a test of the migration on a copy of an old `wizard.json`; Angular build; local add-on.

## Definition of Done
- The user sees the three groups and makes an effect from a template; CHANGELOG, index and `HANDOFF.md` updated.
