# 55 — The other regex fields

**Goal:** every regex field has the editor, with a result that fits the field. Needs 54.

## Scope
- `stage.replace` `expression`: the line after the replacement. Only what the groups in parentheses match is replaced,
  in every match; without a group nothing changes (`stages/replace.go`, v1.23.0): the editor says so. A `replace` value
  that is a template is shown as written, not evaluated.
- `stage.regex` `expression`: the extracted values by group name; `mode` regex names a captured piece.
- `stage.multiline` `firstline`: which lines start a record.
- `regex` of `stage.json`, `stage.logfmt`, `stage.structured_metadata` (names of keys) and `skip_regex` of
  `stage.luhn` (a text): pasted values only.
- Out: the selector (56), running stages.

## Constraints
- As task 53.

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- Tests of the replacement preview against the cases of `replace_test.go` without templates.
- A browser check in `docs/tasks/55-check/`: one field of each kind, save through `alloy validate`. Screenshots.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.
