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

## Agreed when starting (user, 2026-12-13)
- The plain effects (one per kind of layer) are effects of the add-on, and they are still added for a new install or a new
  pattern, beside the template of the same kind.
- An existing effect is the add-on's while it has a name the add-on gave it, changed or not; a renamed one is the user's.
  The same goes for a rename later. (The old page is gone: nothing to decide for it.)

## Done in 1.2.0
- `wizard.json`: every effect has `origin` (`addon` / `user`), set by the add-on; `layered.migrate_origin`, copy
  `wizard.json.before-1.2`. `GET api/wizard` also gives `templates` (made from `default_item`, never stored).
- Library: groups My effects, Effects of the add-on, Templates; a template only makes a new effect; "Create effect" lists
  the templates too. No new dependencies.
- Run: all `tests/test_*.py` (a new test of the migration in `test_layered.py`) and `edge_cases.py`; `ng build`; local
  add-on in headless Edge at 1280 and 390 px, a made-up garland, a made-up old `wizard.json`, no Home Assistant: the
  groups, the dialog, a new effect from a template saved into My effects.
- Not run: ingress, Docker, a real phone, the Russian page in a browser, the real `/data`.

## Verification
- `tests/test_*.py` with a test of the migration on a copy of an old `wizard.json`; Angular build; local add-on.

## Definition of Done
- The user sees the three groups and makes an effect from a template; CHANGELOG, index and `HANDOFF.md` updated.
