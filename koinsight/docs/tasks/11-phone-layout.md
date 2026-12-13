# 11 — Phone layout

## Goal
Feature F15 of `docs/fork-features.md`: the web UI is usable on a phone (Home Assistant app,
about 360-430 px wide): books list, book page, calendar, and the rest of the pages; the theme can be
switched without opening the menu.

## Scope
- Fork `dimabutenko/KoInsight`, `apps/web` only. No server, database or plugin change.
- Source: mdavilag `4b73baa` and the phone parts of `ab46e2c`, read first. Both sit on top of that
  fork's login work, so they are ported by hand (no cherry-pick); the commits name the source and
  the author. Their server logging, login and `postcss` file rename are not taken.

## Design
- One breakpoint hook (`62em`, Mantine `md`, resolved on the first render).
- Shell: sticky header with menu button and theme toggle; the document scrolls, not an inner box;
  no side margins or card frame on a phone; wider touch targets in the menu.
- Tooltips open on touch (they are hover-only by default).
- Calendar: seven columns must fit; a day cell shows a compact mark, a tap on a day shows the books
  and reading time below the grid.
- Books: cards show their title without hover; the table shows the reading status that its hidden
  columns carried.
- Book page: cover and texts, statistics card, tabs, raw values and forms fit the width.
- Statistics and syncs pages: no horizontal overflow.
- Desktop layout stays as it is.

## Constraints
- Fork code is untrusted. No new dependencies.

## Verification
- `npm run build`, type check (no new errors), `npm test --workspace=server`.
- Built server with test data, headless browser at 390 and 360 px, light and dark: every page and
  book tab has no horizontal overflow and no page errors; desktop width compared before and after.
- Not verified here: a real phone and the Home Assistant app (needs a release and an add-on update).

## Definition of Done
- Small commits in the fork; index, `HANDOFF.md`, `ARCHITECTURE.md` updated; what was not run stated.
