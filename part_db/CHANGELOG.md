# Changelog

## 2.22.5.3
* Fixed: menu items did not open in the ingress panel (or on the direct port) after the menu had been built through the other address.

## 2.22.5.2
* Fixed: 2.22.5.1 did not load the script that keeps the open page in the address.

## 2.22.5.1
* The ingress panel keeps the open page in the browser address: a reload or a bookmark opens the same page.

## 2.22.5
* Part-DB 2.22.5 (from 2.22.0): security fixes of 2.22.1-2.22.5 (XSS, permission checks, API/OAuth token access).
* The KiCad API now requires a valid API token with the "Access API" permission.

## 2.22.0.1

- The add-on's own log lines carry a level (`INFO`, `WARNING`, `ERROR`).

## 2.22.0
* Part-DB 2.22.0 (from 2.21.3): saved filter views, planned builds (stock reservation), barcode placeholder in the label editor, more MCP tools (part attachments), tags stored as own database entries, several API and permission fixes. Upstream says this is likely the last 2.x minor release; 3.0.0 will need PHP 8.2 and may need manual steps.
* Database migration: the tags change runs automatically on start (`DB_AUTOMIGRATE=true`). Take a backup of the add-on before updating.

## 2.21.3
* Part-DB 2.21.3 (from 2.21.2): part filter fixes (including negated filters such as "not in project"), attachment list crash, several permission checks, backups fail loudly if the database dump fails
* No database migrations

## 2.21.2.1
* Ingress: accept `X-Forwarded-Prefix` from the Supervisor ingress proxy, so the add-on keeps working after
  `X-Ingress-Path` is removed (Home Assistant 2027.12)

## 2.21.2
* Part-DB 2.21.2 (from 2.20.7): label editor improvements (real paper size, part images, barcode size), creating/updating parts from info providers via API and MCP
* Database migrations run automatically on start (`DB_AUTOMIGRATE`), as required by 2.21.0
* Fixes: WebAssembly loading, gzip assets in browsers without brotli, missing permission checks

## 2.20.7
* Initial release: Part-DB 2.20.7 as a Home Assistant add-on with ingress
* Data (SQLite database, attachments, media) lives in `/data`, so it is part of add-on backups
* MCP server enabled (`/mcp` on the direct port); write tools off by default (option `mcp_editing`)
