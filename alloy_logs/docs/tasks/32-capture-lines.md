# 32 — Capture real lines for the dry runs

**Goal:** on the dry run of a `loki.process` and of relabel rules the user takes real lines from the running Alloy
instead of typing them: **Capture** lists the lines as they arrive, a click fills the input of the dry run.

## Scope
- `ui/src/model/capture.ts` (with tests): read a live debugging stream (`|;|` separated) of
  - `loki.process` (`[IN]: timestamp: ..., entry: ..., labels: {...}, structured_metadata: {...}`; `[OUT]` is ignored),
  - `loki.source.journal`, `.syslog`, `.api` (`[IN] New Log:` with `Message` and `Original`).
- Which stream: the stage page reads the component itself; the rules page reads the sources of those types whose
  `relabel_rules` take the rules of the component.
- `useCapture.ts`, `Capture.tsx`: start and stop, at most 50 lines and 5 minutes, a stream that ends early is opened
  again. A click fills the line (stage page) and all labels.
- Version 0.26.0, CHANGELOG, DOCS, ARCHITECTURE.
- Out: running several lines at once (task 33), a live feed on the pages of the sources, filters, the backend.

## Constraints
- The browser reads `../api/v0/web/debug/<id>` directly; CSP `default-src 'self'`; no new dependency.
- Captured lines are shown as they are (before masking), stay in the memory of the tab and are never stored or logged.
- Rules used only through `forward_to` have no capture.

## Verification
`npm test && npm run build` (in `ui/`), `python tests/test_addon.py`; in the browser behind the CSP against a local
Alloy 1.23.0: capture on a stage page and a dry run of a captured line. Source streams with `Original` exist only in the
patched build (Linux): their parser is tested on texts in the format of the patches. Cannot run here: nginx, the Docker
image, HA.

## Definition of Done
- [x] Checks green; version, CHANGELOG, DOCS and ARCHITECTURE updated.
- [x] Committed; `00-index.md` and `HANDOFF.md` updated.
- [ ] The user has captured lines on HA.
