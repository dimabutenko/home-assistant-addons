# Handoff: Mail Alias Audit (2026-12-20)

## Status
Steps 1-3 done (0.1.1 installed and running on Home, metrics verified); step 4 (Grafana dashboard) not started.
Step 5 (alert "no mail to an old address for N days") is NOT approved, leave it. Outgoing mail (sent from an old alias) added 2026-12-20; icon, logo and DOCS.md added (repo rule). Committed and pushed on the user's approval.

## Completed artifacts
`mail_alias_audit/`: `config.yaml` (0.1.0), `Dockerfile`, `requirements.txt`, `mail_audit/*`, `tests/test_mail.py` (11 tests), README, DOCS, `icon.png`, `logo.png`, CHANGELOG,
ARCHITECTURE, `translations/en.yaml`.

## Verified (run, 2026-12-20)
- Gmail delegation works for all 9 users. Messages found by the query but without the alias in Delivered-To were SENT/DRAFT
  (outgoing), so they are excluded. All 834 counted messages in 90 days are `via=delivered`.
- `python tests/test_mail.py`: 10 tests OK.
- Outgoing: 145 messages sent from old aliases in 90 days, by 3 of 9 users (13 series, recipient domains incl. the old domain itself).
- Real local run with `--dry-run` (incoming): 9 mailboxes, 834 counted messages, 14 old aliases (the earlier note said 16; the Directory
  has 14 on `butenko.by` and 6 on `butenka.com`), 93 series, 82 sender domains, 201 k backfill lines. First run about 2 min, second
  run 6 s with 0 refetched. Only 6 of 14 aliases received mail in 90 days.

## Verified on Home (2026-12-20, add-on 0.1.1)
- Installed from the store (`896c87a1_mail_alias_audit`), key pasted into `key_json`. First cycle about 2.5 min, no errors, 9/9 `mailalias_poll_ok`.
- VictoriaMetrics: 93 received + 13 sent series, 14 alias_info; sums 834 received / 145 sent equal the local run; hourly history 2161 points per series over 90 days; cumulative values 60/30/7 days ago match the local database. Use `last_over_time(x[2h])` for past instants (hourly points).

## NOT verified
- Backfill shown in Grafana; the second and later 15-minute cycles (only the first was checked); `increase()` behaviour at the seam between hourly backfill and live points.
- No `.github/workflows` entry (the camera add-on has none either; local build by the Supervisor).

## Decisions
See ARCHITECTURE.md. New dependencies: the four Google/httplib2 packages above.

## Open
- (Resolved) the key goes into the option `key_json` (0.1.1); no file copy needed. Old note: install path: needs a commit + push (explicit approval) so the store sees the add-on, and the key file copied into the
  add-on config folder on Home. The user has not approved a commit or a push.
- Dashboard (step 4) needs data in VictoriaMetrics first: either the add-on running on Home or a local run pushing to `:8428`.
- Context: stay in the same chat if continuing right away; the dashboard is a different subsystem (smart-home repo, `tools/grafana/`), so a new chat is fine.

## Prompt for the next session
Project: e:\src\home-assistant-addons, add-on `mail_alias_audit`. Read `mail_alias_audit/HANDOFF.md`, `ARCHITECTURE.md`, the repo
`CLAUDE.md`. Task: step 4 only (Grafana dashboard in e:\src\smart-home via `tools/grafana/`, agents `grafana-dashboards` and `dashboard-ux`, checks `tools/vm_gap_check.py`
and `tools/grafana_local.py render`). Do not do step 5 (alert). Admin and test address are in the Windows user env vars `MAILAUDIT_USER`
/ `MAILAUDIT_ALIAS`; key `E:\secrets\mail-alias-audit-35b013747373.json`: never read or print them.
