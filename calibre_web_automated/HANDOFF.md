# Calibre-Web Automated add-on: handoff

## State (2026-12-28)
5.0.2 is committed (`5d7af1c`), **not pushed**, not installed. It serves the whole application on port 18084 so that
the CWA KOReader plugin works; the user chose a domain of its own for readers, ingress stays for Home Assistant.
5.0.1 runs on Home Assistant. Ticket Vikunja 360 is open (80 %). Auto-update of the add-on is off. Backups kept:
"cwa 4.0.8.4 before 5.0.0", "cwa 5.0.0 before 5.0.1".

## Verified
nginx config of 5.0.2 locally against a mock backend (29 checks). Live CWA settings: public registration and
anonymous browsing off, header name `X-Remote-User-Name`.

## Not verified
5.0.2 on Home Assistant, the domain behind the reverse proxy, pairing, sync from a reader, the statistics import,
whether `admin` still has the initial password.

## Pending approvals
No push and no change on Home Assistant is approved. Push target: `origin/main` (the remote has only `main`).

## Next
1. Ask to push; after the build install 5.0.2 and check port 18084.
2. User: passwords in CWA (DOCS.md), the domain in the reverse proxy, download the plugin by that domain, pair the
   Boox.
3. Compare CWA `reading_session` with KoInsight again, decide about KoInsight; finish ticket 360.
4. Delete `C:\temp\cwa`.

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

Supervisor websocket calls need a long `timeout` field for POSTs, else they fail with an empty `unknown_error`.
