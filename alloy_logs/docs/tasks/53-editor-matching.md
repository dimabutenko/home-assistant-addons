# 53 — Matching on lines

**Goal:** the editor shows what the expression matches, with RE2, on real or pasted lines. Needs 52.

## Scope
- Backend `POST /api/match`: a regex, whether it matches the whole value, lines; answer: compile error, or per line the
  match and group positions and group names. Go `regexp` of the standard library; limits on body size and line count.
- Relabel is anchored as Alloy does it: `^(?s:` regex `)$` (`component/common/relabel`, v1.23.0).
- Dialog: matched parts highlighted, "N of M", the compile error under the result.
- Lines: from the live debugging of the `loki.process` (reading of `sample-line.ts` and `model/capture.ts`, moved to a
  shared place) and pasted. Kept in the page only.
- With `source` set in the stage the expression reads an extracted value, not the line: say so; values are pasted.
- Relabel rules: values are pasted. Live label values are a possible later task.
- Out: selecting in a line, the history in Loki.

## Constraints
- As task 52. The server does not store or log the lines. Live system: `GET api/v0/web/...` only.
- Go gives byte positions; the page must highlight correctly for non-ASCII lines.

## Verification
- `cd backend && go vet ./... && go test ./...`; `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- Tests: anchoring, groups, non-ASCII positions, limits, bad regex.
- A browser check in `docs/tasks/53-check/` with the backend and a real Alloy with live debugging where one can run
  (else a made-up stream, stated): lines arrive, the stream closes with the dialog, no CSP violation. Screenshots.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.

## As built (2026-12-26)
- `backend/match.go` (+ test): `POST /api/match` `{regex, wholeValue, lines}`; the answer is `{error}` or
  `{names, lines: [{match, groups}]}`. The first match of a line. Positions are UTF-16 code units, so the page slices its
  strings with them. Limits: 256 KiB, 200 lines, 100 captured pieces.
- `nginx.conf`: an own location keeps the body of `api/match` in memory, no temporary file.
- `web/src/match-lines.ts` in the window, `model/match.ts` (+ test). `web/src/live-lines.ts` is the reader of live
  debugging, shared with `sample-line.ts`; no new dependency.
- **From the log** is offered in a `loki.process` stage without `source`; lines are pasted elsewhere. Under each line its
  captured values.
- `docs/tasks/53-check/run.sh`: a real Alloy 1.23.0 with live debugging, made-up lines pushed into it. 50-check and
  52-check passed again.
