# Calibre-Web Automated add-on: handoff

## State (2026-12-28)
5.0.0 runs on Home Assistant (ticket 358 closed). 5.0.1 (`/kosync/` on port 18084) is committed on branch
`calibre_web_automated/5.0.0`, worktree `E:\src\home-assistant-addons-cwa`; not pushed, not installed. Ticket
Vikunja 360. Auto-update of the add-on is off.

## Verified
5.0.1 nginx config run locally (winget nginx, mock backend): `/opds` and `/kosync/` forwarded, a 3 MB PUT passes,
other paths 404, user header wiped, ingress port refuses a non-Supervisor client.

## Not verified
Image build, Home Assistant, a reader, statistics import.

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
1. Ask to push `calibre_web_automated/5.0.0` to `origin/main`; wait for `build.yml`.
2. Reload the add-on store, partial backup, update the add-on; check the log and, on 18084, `/kosync/users/auth`
   (401 expected; 503 means KOReader sync is off in CWA settings), `/opds` 401, `/` 404.
3. User creates a sync password in CWA and sets up progress and statistics sync on the Boox (DOCS.md).
4. Compare statistics again, decide about KoInsight; record the result in the ticket.
