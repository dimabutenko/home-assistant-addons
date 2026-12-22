# Vikunja add-on

Vikunja `v2.9.1` (pinned) served through Home Assistant ingress. Only the sidebar panel is available; there is no published port.

## Setup
1. Install and start the add-on.
2. Open **Vikunja** in the sidebar. The first start creates the account `homeassistant` and the panel opens already signed in.

## Options
| Option | Default | Meaning |
|---|---|---|
| `autologin` | `true` | Sign in to the panel automatically as the generated user. `false`: normal Vikunja login page; registration is open (the panel is reachable only through Home Assistant) so you can create your own account. |

Restart the add-on after changing the option.

## Security trade-off
With `autologin: true` **everyone who can open the panel acts as the same Vikunja user**. Home Assistant has already authenticated them; Vikunja has no per-person separation in this mode. Registration is closed. The login password is never sent to the browser: nginx inside the add-on posts it to Vikunja and returns only the session token. Only the Supervisor ingress proxy can reach that endpoint.

## Data
Everything is in `/data` (included in add-on backups): `vikunja.db` (SQLite), `files/` (attachments), `secret` (session signing key), `autologin` (generated user name and password, mode 600).

Reset: not supported in place in 0.1.0. Deleting only `/data/autologin` makes the next start fail (the user `homeassistant` already exists in the database). To start clean, stop the add-on and delete both `autologin` and `vikunja.db` (this removes all tasks).

## Troubleshooting
- **Login page appears instead of the tasks:** Vikunja limits logins per client IP (10 per window, HTTP 429). Behind ingress every request comes from one address, so repeated logins (for example clearing browser storage many times) block auto sign-in for about a minute. Wait and reload; no retry is built in.
- **Blank page or broken assets:** check the add-on log; the add-on rewrites paths using the `X-Ingress-Path` header set by the Supervisor.
- **Add-on does not start with an error about the user:** see the log; the credentials file is removed on failure and recreated on the next start.

## Not yet available
Creating tasks from other add-ons / Home Assistant through the API is planned (internal listener with API tokens).

## License
Vikunja is licensed under the GNU AGPLv3 (https://github.com/go-vikunja/vikunja, `LICENSE` of tag `v2.9.1`). This add-on builds the unmodified upstream source with only a build-time base path setting; the source of the build is the pinned upstream tag.
