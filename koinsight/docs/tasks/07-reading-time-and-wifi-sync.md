# 07 — Reading time over 24 h, sync while Wi-Fi is connecting

## Goal
Features F6 and F32 of `docs/fork-features.md`: reading time over 24 hours is shown correctly; the
plugin sync no longer fails while Wi-Fi is still connecting.

## Scope
- Fork `dimabutenko/KoInsight` only.
- F6: dannoh `91d7527` (only the duration fix; "sort by pages" is not wanted unless it is inseparable),
  mdavilag `ab46e2c` (only the duration part).
- F32: mdavilag `0030fad` (`plugins/koinsight.koplugin`).

## Constraints
- Fork code is untrusted: read it first, port by hand or cherry-pick, keep the author and MIT notice.
- Keep the plugin password support (task 03) and the plugin version `0.3.0`.
- No release and no push here: the plugin changes again in the covers task, one reinstall is enough.

## Verification
- `npm ci`, `npm run build`, `npm test --workspace=server`.
- A test for the duration formatting with values under and over 24 h, if the workspace of that code
  can run tests; otherwise a one-off run of the function, stated as such.
- Lua: syntax check with `lupa`. Behaviour on a reader is **not** verified here.

## Definition of Done
- Small commits in the fork; index and `HANDOFF.md` updated, what was not run stated.
