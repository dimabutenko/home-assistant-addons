# 51 — Regex blocks: the model

**Goal:** a regex is read as a chain of blocks and written back; an expression that is not edited keeps every character.

Block editor mockup, accepted by the user (tasks 51-56): https://claude.ai/artifact/8bFPXoxuKg6sawy1xcwSpv. It is a
reference for the behaviour, not code to copy.

## Scope
- `web/src/model/regex.ts` (+ test), no Angular. Blocks: text (newline, tab, CR, ESC shown as such), character run
  (digits, non-space, space, word, set, all except) with a count, any character, start, end, word boundary, one of
  words, one of variants (nested), optional or repeated piece, captured piece (plain or named), ignore case.
- Presets, recognized and written as one block: line does not start with, exception line, date and time.
- `raw`: what the blocks cannot say (other group forms, flags elsewhere than at the start, syntax errors) and more than
  two levels of nesting stay one piece of text, with the reason.
- A block made from plain text escapes every regex character. An unescaped dot between digits (an IP address) is a
  block "any character" and can be reported, never changed by the model.
- Out: any user interface, the backend, the selector.

## Constraints
- RE2 syntax. No new dependency. Each block keeps its source text until it is edited.
- No lines, names or expressions of the user's own configuration in the repository; test data is made up.

## Verification
- `cd web && npm test && npm run build`.
- Tests: every block and preset, every fallback, escaping, unchanged round trip, an edit rewrites only its block.
- `ALLOY_CONFIG_DIR=<folder> npm test` reads every regex of real files (fields of `firstline`, `expression`, `regex`,
  `skip_regex` and the line filters): each is written back unchanged; report how many stay `raw`.

## Definition of Done
The checks pass; `00-index.md` and `HANDOFF.md` updated.

## As built (2026-12-26)
- `web/src/model/regex.ts` and `regex.test.ts`; no new dependency. `looseDots` reports the dots of an address.
- An anchor keeps its source (`\A`, `\z`), but written anew it is `^` or `$`. `\B` and a repeated anchor are `raw`.
- Equal classes in a row are one run (`\d\d` is digits, `{2}`).
- Real files (local copy, not compared with HA): 79 `expression`, 24 `firstline`, 103 line filters, 22 relabel `regex`,
  all written back unchanged; 13 are `raw`: 3 nested too deeply, 10 line filters with a scoped `(?i:`.
- One-off comparison with Go `regexp/syntax` (go 1.27.5) on 400 000 random expressions: Go refused none of those read
  as blocks, and writing them anew did not change their meaning. The script is not in the repository.

