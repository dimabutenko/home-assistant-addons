# 21 — Send a cover set on the reader after "no cover" was remembered

## Goal
A custom cover set in KOReader for a book once found without a cover reaches KoInsight.

## Scope
- Fork: `plugins/koinsight.koplugin` (`cover_sync.lua`), which keeps such books in
  `settings/koinsight_no_cover.lua`. Forget an entry when a cover may have appeared, without opening
  every cover-less book on every sync; check the KOReader API before relying on it.
- Plugin version stays `0.3.0` (the server accepts only it). The user reinstalls the plugin.

## Verification
- Real plugin Lua with stubbed KOReader modules (`lupa`): remembered book, then a custom cover.
- Not verified here: a reader (the user checks it).

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
