# 10: Angular Material: page shell and Library

Accepted by the user on 2026-12-13 (0.61.2).

## Goal
Header, tabs and the Library work in the new front end.

## Scope
- Header ("Preview on", "Next effect", language), tabs, Library (grid with live thumbnails, filter, sort, create, play,
  edit, delete), dialogs, messages.
- The way the texts are translated, and the check that replaces `tests/test_ui_texts.py` for the new code.

## Constraints
- As in task 09. Behaviour as in the old front end: only visible thumbnails are animated.

## Verification
- Local run, both languages, both themes, phone width; build; tests.

## Definition of Done
- Everything the old Library does works; index and `HANDOFF.md` updated.

## The user's look at 0.59.0 (2026-12-13)
- Use a side nav; a FAB for the main action ("Create effect"); Material components and Material's ideas as far as they
  go. This holds for tasks 11-13 too.

## Done in 0.60.0 (2026-12-13), waiting for the user's look
- `mat-sidenav`: side mode from 840 px, over mode below; the window still scrolls (not the drawer content).
- Extended FAB, outlined search field, sort menu, `matTooltip`, progress bar and spinners, ripple on the pictures.
- Open: the editor keeps its own header with "back" and no drawer; "Save" stays in that header (decide in task 11).

## Done in 0.59.0 (2026-12-13), waiting for the user's look
- Views: `#library` (default), `#edit`, `#garlands`, `#palettes`, `#scan` (`nav.ts`; no router, no new dependency), so
  "back" of the browser and the phone works. The last three say that they are on the old page only (tasks 12, 13).
- Choices made while building, to be confirmed: on a phone the four tabs are icons (the names do not fit at 390 px);
  language stays in the menu; the editor shows the name of the effect with a pencil where the effect select was.
- Not in the new page yet (task 11): picking colours and patterns, so an effect made "From scratch" stays stripes.
- Texts: `t('English')` as before, the English text is the key. New texts go to `OWN_RU` in `web/src/app/i18n.ts`, a text
  of a constant is marked with `n()`; the rest comes from `app/static/ru.js` and `help.js` until the switch (task 14).
  `tests/test_web_texts.py` checks the new page, `tests/test_ui_texts.py` stays for the old one.
