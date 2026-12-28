# Vikunja add-on

Vikunja `v2.9.1` (pinned) served through Home Assistant ingress. The sidebar panel is the user interface; there is no published port (see the API listener below for other add-ons).

## Setup
1. Install and start the add-on.
2. Open **Vikunja** in the sidebar. **The first person to do this owns the installation**: an account with their Home Assistant login and name is created and signed in.
3. Everyone who opens the panel later gets an own account that can only read the shared project (project 1, the owner's first project).

## Options
| Option | Default | Meaning |
|---|---|---|
| `autologin` | `true` | Sign in to the panel automatically, each Home Assistant user to their own account. `false`: normal Vikunja login page; registration is open (the panel is reachable only through Home Assistant) so you can create your own account. |
| `shared_project_id` | `1` | Project that accounts other than the owner's can read. `0`: share nothing. |

Restart the add-on after changing an option.

## Accounts
- To change your email use the Vikunja settings (*Update your e-mail address*) and leave the password field empty: the add-on fills in the generated password of your own account.
- Accounts exist only for people who have opened the panel; they are matched by the Home Assistant user id. The display name follows Home Assistant.
- The owner has full rights to their projects. Others read the shared project; they cannot create, duplicate, import or restore projects in the panel (HTTP 403, the buttons stay visible) and have no personal "Inbox". This is enforced on the panel only: an API token of such an account can still create projects through the API listener (port 8100). With `autologin: false` there is no such limit.
- The owner is not a Vikunja instance administrator: that is a licensed feature upstream.
- Removing a Home Assistant user keeps their Vikunja account. Changing `shared_project_id` does not withdraw earlier access: remove it in the project's sharing settings.
- The panel is open to Home Assistant administrators only.
- Home Assistant has already authenticated the person; passwords are generated, stored in `/data` and never sent to the browser. Registration is closed.

### Updating from 0.2.x
The old shared account `homeassistant` becomes the account of **the first person who opens the panel**: it is renamed to their login, and keeps its tasks, bot users and API tokens. So after the update open the panel yourself before anyone else and check that your name is shown.

Make a backup of the add-on before the update (Home Assistant offers it in the update dialog). If someone else got there first, restore it and open the panel yourself first.

## Data
Everything is in `/data` (included in add-on backups): `vikunja.db` (SQLite), `files/` (attachments), `secret` (session signing key), `ha_users.json` (accounts and generated passwords, mode 600), `autologin` (only on installs made before 0.3.0).

To start clean, stop the add-on and delete `vikunja.db`, `ha_users.json` and `autologin` (this removes all tasks).

## Troubleshooting
- **Login page appears instead of the tasks:** see the add-on log for the reason. Vikunja also limits logins to 60 per minute for everyone together (HTTP 429); wait and reload.
- **Blank page or broken assets:** check the add-on log; the add-on rewrites paths using the `X-Ingress-Path` header set by the Supervisor.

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
Call `rest_command.vikunja_add_task` with `title`. A token acts as the user who created it. A token cannot be used for the panel sign-in.

## License
Vikunja is licensed under the GNU AGPLv3 (https://github.com/go-vikunja/vikunja, `LICENSE` of tag `v2.9.1`). This add-on builds the unmodified upstream source with only a build-time base path setting; the source of the build is the pinned upstream tag.
