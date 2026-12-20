# Handoff: Mail Alias Audit (2026-12-20)

## Status
Steps 1-2 of the plan done and verified locally; step 3 (install on Home) and step 4 (Grafana dashboard) not started.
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

## NOT verified
- Docker image build (no docker here; `cryptography`/`rsa` wheels on alpine aarch64 unchecked), run inside HA, the real push to
  VictoriaMetrics, backfill result in Grafana, the key in `addon_configs`.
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
`CLAUDE.md`. Task: step 3 (install on Home: commit/push only with explicit approval, key into addon_configs, verify metrics in VictoriaMetrics)
then step 4 (Grafana dashboard in e:\src\smart-home via `tools/grafana/`, agents `grafana-dashboards` and `dashboard-ux`, checks `tools/vm_gap_check.py`
and `tools/grafana_local.py render`). Do not do step 5 (alert). Admin and test address are in the Windows user env vars `MAILAUDIT_USER`
/ `MAILAUDIT_ALIAS`; key `E:\secrets\mail-alias-audit-35b013747373.json`: never read or print them.
