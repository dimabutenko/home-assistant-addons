# 86 — A block inside stage.match (release 0.35.1)

Vikunja ticket 348.

**Goal:** a `stage.use` inside a `stage.match` has its definition on the stage page: title, form and, opened, its stages.

## Scope
`web/src/model/stage.ts` (nested stages get the definitions), `web/src/model/use.test.ts`; `config.yaml` 0.35.1,
`CHANGELOG.md`.

## Constraints
`.claude/rules/addon-manifest.md`. No new dependency. No push without the user's approval.

## Verification
A test with a nested block which fails before the fix; `npm test`, `npm run build`, `test_addon.py`, `addon-check`; the
page in a browser with a block inside a `stage.match`.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md`, `HANDOFF.md` and the ticket updated.

## Results (2026-12-28, Windows)
- The new test failed before the fix; `npm test` (217 pass, 2 skipped: no `ALLOY_CONFIG_DIR`), `npm run build`,
  `tests/test_addon.py`, `go vet`, `go test`, `addon-check` pass.
- Headless Edge, a copy of `80-check` with the place inside a `stage.match` (temporary, stock Alloy, light scheme):
  the place has the title and the form of the definition and opens into its two stages; no CSP violation, in the console
  only the missing `favicon.ico`.
- `origin/main` merged (docs only), checks repeated and green; pushed. Not run: the image, arm64, HA.

## Results on HA (2026-12-28, after the user's update; read-only)
- Add-on 0.35.1, `started`. `alloy_build_info`: `v1.23.0+alloylogs.3`, `arm64`.
- `/-/ready` and `/-/healthy` OK, 11 of 11 components healthy.
- Log since the last start (2026-12-28T04:51:27Z): no error; 5 warnings, all nginx "upstream response is buffered to a
  temporary file".
- `pipeline/` answers 200 with `default-src 'self'; style-src 'self' 'nonce-...'`.
- `GET /api/pipeline`: `stale` false, `editable` true, 6 files without errors, 2 blocks (`mask_secrets`,
  `keyword_levels`).
- A `stage.use` inside a `stage.match` exists, three places, all `keyword_levels`: `20-journal-pipeline.alloy` line 1131,
  `30-syslog.alloy` line 214, `40-push.alloy` line 130. `mask_secrets` is used twice, outside a match.
- Not verified on HA: the page was not opened in a browser, so the title, form and stages of these places were not seen
  there, and there was no console check.
- Later the same day the user checked the page on HA and confirmed that it works; ticket 348 closed.
