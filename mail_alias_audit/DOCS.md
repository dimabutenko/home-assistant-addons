# Mail Alias Audit

Shows who still uses the **old Google Workspace domain** and when the last mail came or went, so the old domain can be dropped
safely. Per user and old address it counts **incoming** mail (by sender domain) and **outgoing** mail (sent from the old address,
by recipient domain). **Read-only**: it never writes to Google or Home Assistant, reads only a few headers (never bodies),
needs no Supervisor API, ingress, published port or host network.

## Google setup (done once, in the Google consoles)
1. A Cloud project with the Gmail API and the Admin SDK API enabled, and a service account with a JSON key.
2. Domain-wide delegation for the service account (Admin console, Security, API controls) with the scopes
   `https://www.googleapis.com/auth/gmail.readonly` and `https://www.googleapis.com/auth/admin.directory.user.readonly`.
3. Paste the whole content of the JSON key into the option `key_json` (a password field, line breaks are fine). Alternatively put the
   file into the add-on config folder (`addon_configs/<this add-on>/`), name = option `key_file`; it is used only when `key_json` is empty.
   Never commit it. Treat it as a secret: with delegation it can read every mailbox of the domain.

## Options
| Option | Default | Meaning |
|---|---|---|
| `admin_user` | empty | Super admin address; the service account impersonates it to list users |
| `old_domain` | `butenko.by` | Aliases on this domain are watched; they come from the Directory, not from a hand-kept list |
| `key_json` | empty | Content of the service-account JSON key (secret) |
| `key_file` | `service-account.json` | Fallback: key file name inside the add-on config folder |
| `interval` | `15` | Minutes between polls |
| `backfill_days` | `90` | How far back the first poll reads (also for an alias seen for the first time) |
| `victoria_url` | `http://1bd4a9fb-victoria-metrics:8428` | Metrics are posted to `/api/v1/import/prometheus` |
| `log_level` | `info` | `debug`, `info`, `warning`, `error` |

## What is counted
- **Incoming**: the old alias is in `Delivered-To` / `X-Original-To` (fallback: `To`/`Cc`). Spam and trash are read too (label `folder`: `inbox`, `trash`, `spam`; the folder at the first poll that saw the message, archived mail is `inbox`).
- **Outgoing**: a sent message whose `From` is the old alias. Mail written *to* an old address from a new address is not counted.
- Drafts are never counted. Mail deleted for good before the poll that would see it (or after Gmail purged the trash, 30 days) is lost; a shorter `interval` shrinks that window.

## Metrics
`mailalias_received_by_folder_total{user,alias,sender_domain,folder}`, `mailalias_sent_total{user,alias,recipient_domain}`,
`mailalias_alias_info{user,alias}`, `mailalias_last_received_timestamp_seconds{user,alias}`,
`mailalias_last_sent_timestamp_seconds{user,alias}` (0 = nothing in the window), `mailalias_poll_ok{user}`,
`mailalias_last_poll_timestamp_seconds{user}`, `mailalias_cycle_timestamp_seconds`.
The first successful poll of a user also writes an hourly history of the backfill window. Full addresses of senders and
recipients stay in `/data/mail.sqlite` and never go into metrics.

## Troubleshooting
- `poll failed (HttpError 403)` for a user: delegation or scope missing, or the user is not in the domain.
- The log says the key is missing: `key_json` is empty or cut off (paste the whole file, from `{` to `}`), and no key file exists.
- All users fail: wrong `admin_user` or a key of another project.
