# Calibre-Web Automated add-on: handoff

## State (2026-12-28)
5.0.0 runs on Home Assistant, settings migrated; the user confirmed it works. Ticket Vikunja 358 is closed.
Auto-update of the add-on is off. Branch `calibre_web_automated/5.0.0`, worktree `E:\src\home-assistant-addons-cwa`;
`main` on GitHub is at `7a44a13`, later handoff commits are local only.

## Leftovers
The two data copies were deleted (approved). The partial HA backup "cwa 4.0.8.4 before 5.0.0" is kept.
The SSH add-on is stopped. `C:\temp\cwa` (upstream sources, `ha.py`) stays until the `/kosync` decision.

## CWA statistics vs KoInsight (compared on real data 2026-12-28)
- CWA: `reading_session` is empty (no reading time for anyone); it has only read statuses (10 finished, 7 in
  progress for the main user) and KOReader progress records up to 2026-10-08.
- KoInsight: 73.3 h, 22 books, 69 reading days, page data 2025-11-11 to 2026-05-30, 6 annotations, 1 note,
  daily goal 30 min.
- CWA gets history only from a reader's `statistics.sqlite3` over `/kosync/statistics`; port 18084 serves only
  `/opds` since 4.0.8.2, which also blocks KOReader progress sync to CWA. Not run: the import itself.
- Answer given: keep KoInsight for now. Proposed, not approved: open `/kosync` on port 8085.

## Seen, not fixed
The add-on nginx logs a `[warn] upstream sent duplicate header line: "date: ..."` for many requests (log noise).
A fix needs its own ticket.

## Decisions
- `PUID`/`PGID`/`TZ` dropped: image default user 911; Supervisor overrides `TZ`.
- No `watchdog` URL: the image `HEALTHCHECK` (CWA and nginx) covers it.
- New dependency: none (`nginx-light` was already there).

## Other
- The `calibre_web_automated` row in `.claude/skills/addon-check/reference.md` still says `privileged`.

## Next
1. If approved: task and ticket for opening `/kosync` (and the nginx `date` warnings), release 5.0.1.
2. Then sync a reader's statistics, compare again, decide about KoInsight.
3. Delete `C:\temp\cwa`.
