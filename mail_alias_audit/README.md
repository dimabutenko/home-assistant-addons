# Mail Alias Audit

Shows which mail still arrives at, and is sent from, the **old-domain aliases** of Google Workspace users, so you can see who
still uses the old domain and when it can be dropped. Read-only: Directory `users.list` and Gmail `messages.list/get` with `format=metadata` (a few headers; never bodies).

Needs a Google Cloud service account with domain-wide delegation (scopes `gmail.readonly`, `admin.directory.user.readonly`).
Paste the content of its JSON key into the option `key_json` (or put the file into `addon_configs/<slug>/`, option `key_file`).
The key and the admin address are never stored in the repository.

Metrics (VictoriaMetrics): `mailalias_received_by_folder_total{user,alias,sender_domain,folder}`, `mailalias_sent_total{user,alias,recipient_domain}`, `mailalias_alias_info{user,alias}`,
`mailalias_last_received_timestamp_seconds{user,alias}`, `mailalias_last_sent_timestamp_seconds{user,alias}`, `mailalias_poll_ok{user}`, `mailalias_last_poll_timestamp_seconds{user}`,
`mailalias_cycle_timestamp_seconds`. Full sender/recipient addresses stay in `/data/mail.sqlite` only.

Options: `admin_user`, `old_domain` (default `butenko.by`), `key_file`, `interval` (min, 15), `backfill_days` (90),
`victoria_url`, `log_level`. Details: `DOCS.md`; local run and tests: `ARCHITECTURE.md`.
