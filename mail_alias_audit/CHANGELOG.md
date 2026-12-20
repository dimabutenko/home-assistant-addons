# Changelog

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
