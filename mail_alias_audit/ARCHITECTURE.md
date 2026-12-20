# Mail Alias Audit: architecture

## Goal
Count mail that still arrives at the OLD Workspace domain (`butenko.by`; users moved to `butenka.com`; the old addresses are
per-user aliases) and export it to VictoriaMetrics/Grafana, to decide when the old domain can be dropped.

## Data flow
Directory `users.list` (impersonating `admin_user`) -> active users with aliases on `old_domain` -> for each user (impersonated,
`gmail.readonly`) one Gmail query per alias -> `messages.get(format=metadata)` of unseen ids -> `parse.classify` -> SQLite
`/data/mail.sqlite` -> `metrics.live` (+ `metrics.backfill` once per user) -> POST `/api/v1/import/prometheus`.

Modules (`mail_audit/`): `parse.py` (pure: alias and sender domain), `store.py` (SQLite), `metrics.py` (Prometheus text, push),
`google.py` (the only module that imports Google libraries), `main.py` (cycle, CLI).

## Decisions
- Gmail API + service account with domain-wide delegation (BigQuery Gmail logs rejected: billing, edition, no history).
- Scope `gmail.readonly` (the narrower `gmail.metadata` does not allow the search `q`). Code requests `format=metadata` with
  the headers From/To/Cc/Delivered-To/X-Original-To/Date only.
- Query per alias: `(to:A OR cc:A OR deliveredto:A) after:<since> -in:sent -in:drafts`; spam and trash are included (`includeSpamTrash=true`, incoming only; since 0.1.2).
  `since` is kept per (user, alias) and re-read with a 1-day overlap; the primary key (user, msg_id) drops duplicates.
  A new alias is read back `backfill_days`.
- Outgoing (added 2026-12-20, to see which users still use the old address): query `from:A in:sent after:<since>`; counted when a SENT message has an old alias in `From` (`direction=out`, recipient = first To/Cc). `state` is kept per (user, alias, direction); metrics `mailalias_sent_total{recipient_domain}`.
- Folder (0.1.2): taken from `labelIds` at the first read and never updated (`TRASH` -> trash, `SPAM` -> spam, else inbox), exported as the label
  `folder` of `mailalias_received_by_folder_total` (new name, so the old unlabelled series cannot be double counted). Why: a message the user
  deletes later must stay counted; "first sight" keeps the counter monotonic. `last_received` ignores spam.
- Migration 0.1.2: `ALTER TABLE` adds `folder` (old rows -> inbox / sent); per user once (`meta fo:<user>`) the whole backfill window is re-read with
  spam/trash (stored ids are skipped), then the hourly history is pushed again (`meta bf2:<user>`).
- An incoming message is counted when the alias is in `Delivered-To`/`X-Original-To` (`via=delivered`, the reliable case, also Bcc);
  To/Cc is a fallback (`via=tocc`). SENT mail from another address and drafts are never counted.
- Aliases come from the Directory, filtered by `old_domain`; no hand-kept list. No Google Groups in this domain (user confirmed).
- Metrics carry `sender_domain`, not full addresses (cardinality). Full sender addresses only in SQLite.
- Backfill: hourly cumulative points with timestamps per series, starting at 0, pushed once per user after the first successful
  poll; the flag (`meta bf:<user>`) is set only after a successful push. Live points have no timestamp.
- One broken mailbox does not stop the others (`mailalias_poll_ok{user}`=0).
- Secrets: the key is pasted into the password option `key_json` (changed 2026-12-20: copying a file into the add-on config folder
  was not possible from here); fallback is a file in the add-on config folder (`map: addon_config:ro` -> `/config`). Admin address in an option.
- Dependencies (pinned in `requirements.txt`): google-api-python-client 2.204.1, google-auth 2.63.7, google-auth-httplib2 0.4.4,
  httplib2 0.32.1, installed in a venv in the image.

## Known limits
- `sender_domain` series only grow (82 distinct domains, 93 series in the first 90 days). If it gets heavy, collapse rare domains to `other` in the dashboard or the exporter.
- Counts reflect what is still in the mailbox (spam and trash included, 30 days in trash). Mail deleted for good between two polls, or purged from the trash before it was first read, is lost; `interval` min is 5. Gmail `after:` works on received date.
- Outgoing mail is read from `in:sent` only: sent mail that was trashed is not seen.
- Old series `mailalias_received_total` (0.1.0-0.1.1) stay in VictoriaMetrics until deleted by hand.
- Mail rejected or auto-deleted by a user's filter before delivery never shows.

## Local run
Tests: `python tests/test_mail.py` (no network). Real run: `python -m mail_audit --once --dry-run --options opts.json
--key <key.json> --data-dir <dir>` with `MAILAUDIT_ADMIN` set; `--dry-run` pushes nothing.
