# 47 — Forms: the shared frame and the stage forms

**Goal:** the panel of a stage (saved, added, new) is a clear form in Angular Material: settings in titled cards
grouped by meaning, lists typed as chips. Every block type gets the look of its fields, since they share the inputs.

## Scope
- Rules taken from `../../../twinkly_garland/docs/tasks/09-angular-prototype.md` ("Decisions" and the rounds of the
  user's remarks) and its front-end sources. Mockup: https://claude.ai/artifact/UxwKUJnQhuakDJ7eDEjSKf.
- Panel head: type name, `file:line`, icon buttons Move up, Move down, menu (Add before / after / inside, Copy where
  the chain has it), "?", Close. An operation that cannot be done is off and says why, as now.
- A `Form | Code` toggle; in Code, the button that edits the text stays.
- Cards (`mat-card` outlined): the comment alone, then one card per group with a title; a thin line between settings.
- Groups are declared with each stage type in `web/src/model/`; a type without groups has one card `Settings`. A test:
  every field of every stage type is in exactly one group.
- Fields: outline; "?" is a standard icon button (24 px icon, 48 px touch area); a `true`/`false` setting is a slide
  toggle (default shown when absent; back to the default on an absent attribute is no change; an expression stays
  text). Nested blocks are cards of their own with Remove in the card head.
- Lists (`ListField`, `NumberListField`) are `mat-chip-grid` inputs: Enter or a comma adds, each chip has a remove
  button, text left in the input is taken when the focus leaves. The form value stays the same comma-joined text, so
  the model and the written bytes do not change.
- Footer pinned to the bottom of the panel: Review changes / Apply / Add, Discard or Cancel; Delete apart.
- Out: the panels of components and rules, add block, the text editor and the review/diff beyond what they get from
  the shared inputs (48); the rules page; a release.

## Constraints
- Library components as they are, no restyling of their insides. Icons are own inline SVG, as on the page.
- CSP, relative URLs, no branch on a type name in the UI. `@angular/material` only: no new dependency.
- Behaviour, checks, warnings and written bytes do not change.
- If it does not fit one session, stop after the frame and fields and move the grouping into a follow-up part.

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`; note the build's peak memory if it grew
  noticeably (the HA host is short of memory).
- `docs/tasks/43-check/` updated to the new controls and run: edit and save as form and text, add, move, delete,
  chips add and remove, a toggle, light, dark, 390 px, no CSP violation.
- Screenshots of `stage.drop`, a `stage.metrics` with a nested block and a list field, desktop and 390 px.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.

## As built (2026-12-26)
- As specified. `Delete` stands under the form, above the pinned footer. `Code` of a stage that is not saved shows the
  text to edit, as before; with nothing changed the toggle also leads back to the form.
- The rules page and the component panels got the shared inputs and, through `app-side`, the new head (`?` and close as
  icons); their operation buttons are unchanged.
- `scroll-padding` on the stage panel: a field scrolled into view was covered by the footer.
- Run in headless Edge on Windows: `43-check` (light, dark, read-only, 390 px) and `44-check` (light, dark); no CSP
  violation. Peak memory of the build, sampled over the process tree: 0.68 GB (before: 0.93 GB; the sampling is noisy).
- Not verified: on HA, touch, a screen reader, an IME or a phone keyboard in the chip inputs.
