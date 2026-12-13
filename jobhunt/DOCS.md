# JobHunt

Self-hosted remote job search. JobHunt collects vacancies from public job feeds, scores them against your resume with
an LLM (your own Google Gemini key) and keeps a shortlist per user. Nothing is sent to anyone without a click.

The add-on runs the prebuilt image `ghcr.io/dimabutenko/jobhunt` and opens in the Home Assistant sidebar through
ingress. There is no Dockerfile here: the add-on `version` equals the image version.

## First run

1. Install and start the add-on. There is no setup code and no password in this mode.
2. A Home Assistant **administrator** opens the JobHunt panel first. That person gets the JobHunt admin account.
3. Every other Home Assistant user who opens the panel gets a disabled account and sees a waiting page until the
   admin enables it on the Users page. A non-admin who opens the panel before the admin sees "not set up yet", and
   nothing is created.
4. Each user adds their own model key in Settings. Keys are stored encrypted and are never shown again.

Display names follow Home Assistant. Signing in, signing out and passwords are handled by Home Assistant.

## No published port, on purpose

The app trusts the Home Assistant user headers only from the Supervisor address. The add-on publishes no port, so the
only way in is the ingress panel. Do not add a port mapping.

## Data and backup

Everything (database, encryption key ring) lives in the add-on's `/data`. The image starts as root, gives `/data` to
user id 1654 and runs the app as that user without capabilities. A Home Assistant backup of the add-on is the backup;
the database and the key ring belong together, so restore them together.

The add-on starts on an empty `/data`. Moving an existing password-based installation into it is not supported.
