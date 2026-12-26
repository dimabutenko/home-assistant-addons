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

## As built (2026-12-26)
- `RegexField.use` (`line`, `rule`, `replace`, `extract`, `firstline`, `keys`, `skip`) replaces `wholeValue`; the
  window and the matching follow it.
- Backend: `POST api/match` takes an optional `replacement` and answers per matching line `replaced`
  `{spans, after, inserted}`, as `getReplacedEntry` of `replace.go` does it; all replaced lines together at most 1 MiB.
  The cases of `replace_test.go` without templates are in `backend/replace_preview_test.go` (not in `web/`: only the
  backend has RE2).
- `extract`: the capture toggle gives a free name (`value`, `value2`), only named groups are listed.
- `firstline`: ▶ starts an entry, ↳ is joined to it, – is before the first start.
- Checked: `55-check` (a save through `alloy validate` of `replace`, `regex`, `skip_regex`; light, dark, 390 px; no CSP
  violation). `multiline` and `json` were opened and not saved; `logfmt` and `structured_metadata` were not opened.
