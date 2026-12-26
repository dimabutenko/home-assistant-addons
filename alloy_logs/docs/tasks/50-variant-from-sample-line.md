# 50 — A beginning of a line from a sample line

**Goal:** in "starts with any of" a variant is made from a real line: take the line from the log or paste it, select its
beginning, choose which parts may vary. No regex is typed. Needs task 49.

Mockup, example of the beginning of a line (pasted line only): https://claude.ai/artifact/8xwhXXFeKCansGMdgv8NUi.

## Scope
- `From a sample line` under the variants, with two ways to the line:
  - **From the log:** the lines that now enter this `loki.process` (live debugging, `api/v0/web/debug/<id>`, read by
    `web/src/model/capture.ts`), up to `MAX_CAPTURED`; a tap picks one. The stream is closed when a line is picked, the
    panel closes or another stage is selected.
  - **Pasted:** a text field.
- The user selects the beginning. Runs of digits start as "any number" (`\d+`), words stay as written; a tap switches a
  word to "any word" (`\S+`) or a number to "exactly this". Everything else is escaped.
- The regex and the matched part of the line are shown; `Use as a variant` adds it (an empty variant is replaced).
- States that say what to do: no line has arrived yet; live debugging is off (option `live_debugging`).
- The line is the one that enters the component: stages above the `match` may have changed it. The page says so.
- Out: history from Loki, a check of the whole selector against lines, pieces for other conditions, the backend.

## Constraints
- As task 49. Lines are kept in the page only, never stored or logged.
- Live system: `GET api/v0/web/...` only.
- Only `\d+`, `\S+` and escaped text are generated, so the preview in the browser means the same as in Go (RE2).

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- Model tests: the split into parts, escaping of every regex character, the regex matches its own sample.
- Browser check in `docs/tasks/50-check/` against a real Alloy with live debugging where one can run (else a made-up
  stream, stated): both ways, the stream closes, light, dark, 390 px, no CSP violation. Screenshots.
- Not verifiable here: selecting by touch (the user tries it on the phone).

## As built
- `From a sample line` is under the beginnings of both "starts with any of" and "does not start with any of".
- **From the log** and the pasted line share one field, `Sample line`; a picked line can be edited there. The beginning
  is from the start of the line to the end of the selection.
- The stream also stops after 50 lines, after 5 minutes and with **Stop**; a quiet stream that the proxy cuts is opened
  again (seen through the repository `nginx.conf`, no change to it was needed).
- Checks on Windows, 2026-12-26: `web` 132 tests (1 skipped: real files, `ALLOY_CONFIG_DIR`) and build,
  `tests/test_addon.py`, `50-check` in headless Edge against Alloy v1.23.0 with and without live debugging (light, dark,
  390 px, no CSP violation), `alloy validate` of a selector made from a line with every regex character. The backend is
  unchanged. Not verified: on HA (through Ingress, with the patched Alloy), selecting by touch, a screen reader.
- Run: `sh run.sh <work folder>` in `50-check/`.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.
