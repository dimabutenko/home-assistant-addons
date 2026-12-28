# Calibre-Web Automated add-on: handoff

## State (2026-12-28)
5.0.1 is pushed (`d2c3aa5`), built, installed and running. Ticket Vikunja 360 is open (80 %), waiting for the
reader. Auto-update of the add-on is off. Backups kept: "cwa 4.0.8.4 before 5.0.0", "cwa 5.0.0 before 5.0.1".

## Verified on Home Assistant
On 18084: `/kosync/users/auth`, PROPFIND `/kosync/statistics`, `/opds` answer 401 (also with a forged user
header), `/`, `/login` 404. Ingress 200. No duplicate-`date` warnings after the update.

## Not verified
Sync from a reader (progress and statistics), the statistics import.

## CWA statistics vs KoInsight (real data, 2026-12-28)
CWA has no reading time (only read statuses and progress records). KoInsight has 73.3 h, 22 books, 2025-11-11 to
2026-05-30, annotations, a note, a daily goal. Keep KoInsight until a reader's statistics are in CWA. The user's
reader is a Boox; the `blazer` progress records are probably the Pixel 10 Pro (its codename).

## Decisions
- `PUID`/`PGID`/`TZ` dropped: image default user 911; Supervisor overrides `TZ`.
- No `watchdog` URL: the image `HEALTHCHECK` (CWA and nginx) covers it.
- New dependency: none (`nginx-light` was already there).

## Other
- The `calibre_web_automated` row in `.claude/skills/addon-check/reference.md` still says `privileged`.
- Kept: partial HA backup "cwa 4.0.8.4 before 5.0.0". SSH add-on stopped. `C:\temp\cwa` (upstream sources `src5`,
  `ha.py`) is deleted when the task ends.

## Next task (user, 2026-12-28): make the CWA KOReader plugin work
Requirement, not optional: the plugin must work from the Boox against this add-on. Found so far (from
`C:\temp\cwa\src5`, nothing run):
- Plugin `koreader/plugins/cwasync.koplugin` calls `/api/sync/v1` (`pair/start`, `pair/poll`, `match`, `books/`,
  `plugin`), `/kosync`, `/opds` (incl. `/opds/send-to-device`); `/cover` also appears.
- Port 18084 serves only `/opds` and `/kosync/`, so pairing and the library get 404.
- To check: how the downloaded plugin learns the server address (it is downloaded through ingress, so it may
  get an address the reader cannot reach), where the QR pairing is approved (web page on which host), how each
  `/api/sync/` and `/cover` route authenticates (user header is wiped on this port).
Then: ticket, design, the user's approval, 5.0.2 (port rules, DOCS), local nginx test, ask before push.
The plugin page's extras (Bookshelf, CWA look, ZenOS) are cosmetic; the user does not need to select them.

## Next
1. The user creates a sync password in CWA and sets up progress and statistics sync on the Boox (DOCS.md).
2. Compare CWA `reading_session` with KoInsight again, decide about KoInsight; finish ticket 360.
3. Delete `C:\temp\cwa`.

Supervisor websocket calls need a long `timeout` field for POSTs, else they fail with an empty `unknown_error`.
