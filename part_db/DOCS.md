# Home Assistant Add-on: Part-DB

[Part-DB](https://github.com/Part-DB/Part-DB-server) (inventory of electronic components) as a Home Assistant add-on,
with ingress and the built-in MCP server for AI assistants.

Wraps the upstream image `jbtronics/part-db1` (the version in `config.yaml` / `Dockerfile` follows upstream).

## Options

| Option | Default | Meaning |
|---|---|---|
| `mcp_editing` | `false` | Allow the MCP server to change data |

## How it works

* **Ingress**: Part-DB understands the path prefix in `X-Forwarded-Prefix`. Newer Supervisor versions send it
  themselves; for older ones `ha-ingress.conf` (Apache) copies it from the deprecated `X-Ingress-Path`. The header is
  dropped for anything but the ingress proxy, so requests on the direct port get no prefix.
* **Page in the address**: `ha-path-sync.js` (added to the page template by the `Dockerfile`) reports the open page to the HA
  app panel, which puts it into the browser URL, and opens that page again after a reload.
* **Menu cache**: the `Dockerfile` adds the path prefix to Part-DB's per-user cache key, so ingress and the direct port
  do not share cached menu links.
* **Data**: `ha-entrypoint.sh` bind-mounts `/data/partdb/uploads` (SQLite DB `app.db`, attachments, automigration backups) and
  `/data/partdb/media` over the image's `VOLUME` paths, so everything is part of the add-on backup. `APP_SECRET` is generated
  once into `/data/partdb/app_secret`.
* **First start**: migrations run automatically and the log prints the initial password of the `admin` user. Change it
  right away (user menu -> settings).
* **MCP**: enabled, endpoint `http://<host>:8087/mcp` (Streamable HTTP, `Authorization: Bearer tcp_...`). Create an API token in
  the user settings (scope Read-Only is enough for searching). Write tools stay off until the option `mcp_editing` is set.
* The direct port (8087) is only needed for MCP/API clients; remove the mapping in the add-on network settings if unused.
