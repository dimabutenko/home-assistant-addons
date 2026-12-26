# 46 — Stage list: cards without code, no tree mode

**Goal:** `#/process/<id>` shows the stages of a `loki.process` as one list in file order. A card says the type of the
stage and, below it, its comment; it shows no code. Every `stage.match` opens and closes by its own arrow.
Mockup: https://claude.ai/artifact/UxwKUJnQhuakDJ7eDEjSKf (the list only; the form is task 47).

## Scope
- `web/src/stages.ts`, `web/src/styles.scss`:
  - Remove the Collapsed/Expanded switch, the branch rail and the section headers. Several matches can be open at
    once; inner stages are indented. A match is closed at first.
  - Card: the type name; second line the comment of the stage (all its lines joined by spaces), one line cut with an
    ellipsis, the whole comment in the tooltip of the card. Without a comment there is no second line. No selector,
    regex, value, setting name or result of a match.
  - Right side: number of stages of a match, dropped-lines counter, `new, not saved` for an added stage, and
    `drops lines` for a match with `action = "drop"` (chosen by Claude, not in the mockup: tell the user).
  - The arrow is named after the card for a screen reader (type and comment).
- Delete `web/src/model/sections.ts` and `sections.test.ts` (and its entry in `npm test`): nothing else uses them.
- `docs/tasks/43-check/check.mjs`: follow the new list (no sections, no Expanded/Collapsed, open matches by arrow).
- Out: the forms (47, 48), the rules tiles and the graph cards, a release (version, CHANGELOG entry).

## Constraints
- `ARCHITECTURE.md`, "Angular front end": CSP, relative URLs, no branch on a component type name outside the model.
- No new dependency; no change to the backend or to how files are written.

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- `docs/tasks/43-check/` (`serve.sh <its config> <fresh work folder>`, `check.mjs`): light, dark, 390 px; a long
  comment is cut without sideways scrolling; no CSP violation. Stop the started backend and nginx.
- Screenshots of the list (desktop and 390 px) shown to the user.

## Definition of Done
The checks pass, screenshots sent, `00-index.md` and `HANDOFF.md` updated.
