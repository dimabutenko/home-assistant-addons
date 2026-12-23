# Changelog

## 0.1.3

- Stops cleanly on SIGTERM (exit 0): before, the Supervisor killed the add-on after 10 s (exit 137) and left it in state "error".
- The startup log shows the real add-on version (it was hard-coded).

## 0.1.2

- Incoming mail in spam and trash is now read too (`includeSpamTrash`), so mail the user deleted between two polls is not lost.
  Each message keeps the folder it had when first seen (`inbox` / `trash` / `spam`; archived counts as `inbox`).
- New metric `mailalias_received_by_folder_total{user,alias,sender_domain,folder}` replaces `mailalias_received_total`
  (the old series stay in VictoriaMetrics but are no longer updated; delete them by hand when not needed). `mailalias_sent_total` is unchanged.
- One-time migration per mailbox: the whole backfill window is read again (with spam and trash) and the hourly history is
  pushed again with the `folder` label. Flags `fo:<user>` and `bf2:<user>` in the database.
- `mailalias_last_received_timestamp_seconds` ignores spam.

## 0.1.1

- New option `key_json` (password field): paste the content of the service-account key into the add-on options instead of copying a file.
  The key file in the add-on config folder (`key_file`) is only the fallback when `key_json` is empty.

## 0.1.0

- First version: polls the Gmail headers of every active Workspace user that has aliases on `old_domain` (Directory API,
  service account with domain-wide delegation), keeps one SQLite row per message, pushes metrics to VictoriaMetrics.
- Incoming: mail whose `Delivered-To` / `X-Original-To` (fallback To/Cc) names an old alias (`mailalias_received_total`).
- Outgoing: sent mail whose `From` is an old alias (`mailalias_sent_total{recipient_domain}`), to see who still uses the old address.
- Drafts are never counted; mail written to an old address from a new one is not counted.
- 90-day hourly backfill per user on the first successful poll; then a poll every `interval` minutes.
