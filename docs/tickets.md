# Bug tracker rule

Every fix in the smart home system, add-on fixes included, is tied to a ticket in Vikunja project 1, so the
log-collecting agent (HaLogAgent) can use what was learned.

## Rule
1. Work from the ticket. Without a number, search project 1, open and closed tasks, for the same problem.
2. No ticket: create one from the template below. A task without a `## Tracking` block with `Fingerprint` is not read
   as a proper ticket.
3. A closed ticket whose problem came back is reopened (`{"done": false}`), not duplicated.
4. After the work, record the result in `## Resolution`, also when the issue was not confirmed or not fixed.
5. Closing a ticket needs the owner's approval.

## API
Base URL and token: user env vars `VIKUNJA_URL`, `VIKUNJA_TOKEN`. Never print the token.
Always add `?format=markdown` (the default is HTML).

```powershell
$v = [Environment]::GetEnvironmentVariable('VIKUNJA_URL','User')
$h = @{ Authorization = "Bearer $([Environment]::GetEnvironmentVariable('VIKUNJA_TOKEN','User'))" }
# search (open and closed; paged, see total_pages)
Invoke-RestMethod "$v/api/v2/projects/1/tasks?format=markdown&q=<words>&per_page=50" -Headers $h
# read
Invoke-RestMethod "$v/api/v2/tasks/<id>?format=markdown" -Headers $h
# create: POST $v/api/v2/projects/1/tasks?format=markdown   (application/json)
# update: PATCH $v/api/v2/tasks/<id>?format=markdown        (application/merge-patch+json, changed fields only)
# send the body as UTF-8 bytes: [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json))
```
Before changing a description, save the old one to a file; read it back and check that all sections are intact.

## New ticket
- `priority` / `hex_color` by severity: info 1 `4a90d9`, warning 2 `f5a623`, error 3 `d0021b`, critical 4 `7b0000`.
- `Fingerprint`: `area:problem`, lowercase, stable (`network:lan-link-loss`, `addon:esp-rs-builder-crash`).
- `Id`: `INC-` + first 8 hex digits of SHA-256 of the fingerprint:
  `[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($fp))).Substring(0,8).ToLower()`
- `Category`: config_or_code_fix, device_or_network, external_service, maintenance_expected, noise_candidate, unknown.
- Omit empty sections.

```markdown
## Summary
What fails, where, what the user sees.

## Cause (confirmed|likely|unknown)
One or two sentences.

## Evidence
> MM-DD HH:MM:SS host/service: exact log line

## Symptoms
- exact error text

## Affected components
- component

## Affected entities
- domain.object_id

## Suggested checks
- LogQL query or check

## Related files
- path

## Tracking
- Id: INC-xxxxxxxx
- Fingerprint: area:problem
- Severity: warning
- Status: open
- Category: config_or_code_fix
- Agent fixable: no
- First seen: 2026-01-01T00:00:00.0000000+00:00
- Last seen: 2026-01-01T00:00:00.0000000+00:00
- Seen: 1
- Recent occurrences: 2026-01-01T00:00:00.0000000+00:00
```

## Task fields
Fill these on every ticket you create or change, not only the description:
- `title`, `priority`, `hex_color` (see New ticket).
- `start_date` = `First seen`, `end_date` = `Last seen` (RFC 3339).
- `percent_done` (0..1): keep it current while you work on the ticket (start, milestones, finish); 1 when the task
  is closed, 0 when it is reopened.
- Labels: the fingerprint area (the part before `:`), the `Category` (not `unknown`), and `agent_fixable` if
  `Agent fixable: yes`. Use an existing label, create it only if missing:
  - `GET $v/api/v2/labels?per_page=50` (paged); `POST $v/api/v2/labels` with `{"title":"network"}`
  - add: `POST $v/api/v2/tasks/<id>/labels` with `{"label_id":<n>}`; remove: `DELETE $v/api/v2/tasks/<id>/labels/<n>`

Leave assignees, due date, reminders and repeat empty.

## Result
One section `## Resolution`, directly before `## Tracking`; update it, never add a second one. Do not edit other
sections or the title: the agent rewrites its own sections and keeps unknown ones. Facts only, no secrets, about
2000 characters at most. Inside use only `###` subheadings (`## ` starts a new section).

```markdown
## Resolution
- Verdict: confirmed | partly confirmed | not confirmed
- Outcome: fixed | no fix needed | cannot fix | waiting for owner
- Checked: YYYY-MM-DD

### Actual cause
One or two sentences, marked proven, likely or unknown.

### Missed by the collecting agent
Facts the ticket lacks and wrong claims in it, each with evidence (log line with time and source, config, code
location). "nothing" if so. For a ticket you created yourself: why the agent has none, if known.

### Fix
What changed, where, commit or version. If nothing changed, why.

### Verification
What you ran or observed and the result; what is not verified.

### How to recognise next time
The log text or query that shows the fault, and what looks similar but is normal.
```
