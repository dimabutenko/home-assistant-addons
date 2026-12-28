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

## Next
1. The user creates a sync password in CWA and sets up progress and statistics sync on the Boox (DOCS.md).
2. Compare CWA `reading_session` with KoInsight again, decide about KoInsight; finish ticket 360.
3. Delete `C:\temp\cwa`.

Supervisor websocket calls need a long `timeout` field for POSTs, else they fail with an empty `unknown_error`.
