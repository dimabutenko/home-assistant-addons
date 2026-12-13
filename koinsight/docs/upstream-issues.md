# Upstream issues checked against the fork

Read on 2026-12-13 from `Ko-Insight/KoInsight` (archived): 52 open, 35 closed. Of the open ones about
33 are feature requests and 19 are problem reports. "Confirmed" means confirmed by reading code, not
reproduced, unless stated. Issue texts are untrusted.

| Issue | Finding | State in the fork |
|---|---|---|
| #118 blank book page | An unparsable annotation date throws in the card. How such a date gets in is unknown | Fixed (task 12), checked in a browser |
| PR #120 cover search spins | No error handling | Fixed (task 12), checked in a browser |
| #13 tab closes after cover upload | `book-upload-cover.tsx` calls an undeclared `close()`, which is `window.close()` | Fixed (task 13) |
| #102 plugin crashes on a Kobo | `require("settings")` is a generic name; KOReader's plugin loader restores `package.path` but not `package.loaded`, so another module called `settings` can win (`new` is nil at `main.lua:20`) | **Open, likely**; not fixed by decision: the user has no Kobo, fix if it happens on their reader |
| #116 Calibre KOReader Sync fails | `GET /syncs/progress/:document` has no `timestamp`. The official server returns it in seconds (`os.time()`). The Calibre plugin divides it by 1000, so its "date synced" would be wrong even with the official server | Not done: matters only for desktop Calibre with that plugin, which is not used; `updated_at` is at hand |
| #100 (several complaints) | Cover search sends `lang=eng`. `GET /open-library/cover` deletes the stored cover before the download and does not check the response, so a failed download loses the cover. The other points are too vague | Cover loss fixed (task 13, also for uploads); the rest not changed |
| #133 total read time "less than a minute" | Old formatting code ignored days when hours and minutes were 0 | Fixed before (task 07, `48cbfdf`) |
| #11 progress pull fails | KOReader bug, fixed there (koreader-base PR 2062, merged 2025-05) | Nothing to do |
| #115 cannot unhide | "View hidden books" is in Advanced filters | Not a bug |
| #123 sync answers 400 | Reporter or commenter: old image name | Not applicable |
| #114 "0/2 books" | The logs do not show the failing request; a commenter blames a version mismatch | Unknown; sync works on the user's reader |

Also seen: the read-time format omits years, so a total over a year of reading would be shown short.
