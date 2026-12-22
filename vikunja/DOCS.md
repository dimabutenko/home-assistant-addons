# Vikunja add-on

Vikunja `v2.9.1` (pinned) served through Home Assistant ingress. The sidebar panel is the user interface; there is no published port (see the API listener below for other add-ons).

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

## Creating tasks from other add-ons and Home Assistant (API listener)
Besides the panel, the add-on listens on port `8100` inside the add-on network (by default no published port, not reachable from your LAN; to reach it from the LAN set a host port in the add-on **Network** tab, and pick a number that no other add-on uses, for example not `8100` if Zigbee2MQTT Hutor has it). It accepts only Vikunja **API tokens**; there is no auto sign-in there, and the sign-in, registration, token-management, password-reset and websocket endpoints are refused (403). A request without `Authorization: Bearer tk_...` gets 401.

1. In the Vikunja panel open **Settings -> API Tokens** and create a token. Minimum permissions to create tasks: `tasks`: create, read_one, read_all; `projects`: read_all, read_one (add `projects` create if the caller must create projects). Copy the token at once (it is shown only at creation).
2. Find the add-on hostname on the add-on page in Home Assistant (the *Hostname* field, form `<repository-hash>-vikunja`).
3. Call `http://<addon-hostname>:8100/api/v1/projects/<project_id>/tasks` with `PUT`, or `http://<addon-hostname>:8100/api/v2/projects/<project_id>/tasks` with `POST`; body `{"title": "..."}`, header `Authorization: Bearer <token>`. `GET /api/v1/projects` lists project ids (the default project "Inbox" is usually `1`).

Home Assistant example (`configuration.yaml`; keep the token in `secrets.yaml`):
```yaml
rest_command:
  vikunja_add_task:
    url: "http://<addon-hostname>:8100/api/v2/projects/1/tasks"
    method: post
    headers:
      Authorization: !secret vikunja_bearer   # the secret holds: Bearer tk_...
      Content-Type: application/json
    payload: '{"title": "{{ title }}"}'
```
Call `rest_command.vikunja_add_task` with `title`. Tokens belong to the `homeassistant` user, so tasks land in its projects. A token cannot be used for the panel sign-in.

## License
Vikunja is licensed under the GNU AGPLv3 (https://github.com/go-vikunja/vikunja, `LICENSE` of tag `v2.9.1`). This add-on builds the unmodified upstream source with only a build-time base path setting; the source of the build is the pinned upstream tag.
