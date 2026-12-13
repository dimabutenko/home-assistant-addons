# 03 — Password for the KOReader endpoints, CORS removed

## Goal
With a password configured, nobody can upload through the plugin API or create a sync account
without it. The server sends no CORS headers.

## Design
- **Password source:** environment variable `KOINSIGHT_PASSWORD`; if unset, `password` in the
  add-on options file `/data/options.json` (`OPTIONS_PATH` overrides the path). Empty or absent:
  endpoints stay open and the server logs a warning. An options file that exists but cannot be
  parsed stops the start (never silently open).
- **Plugin API** (`/api/plugin/*`): HTTP Basic auth, any user name, checked before the body is
  parsed. `GET /api/plugin/download` stays open (public plugin code, used by the web UI button).
- **Plugin:** a password field in its settings, sent as the `Authorization` header. An older
  installed plugin also works with `http://user:password@host` as the server URL.
- **Kosync registration** (`POST /users/create`): stock KOReader sends `md5(password)`, so an
  account can be created only if its password equals the add-on password. Refusal: status 402
  (the registration error of the kosync protocol) with a `message` that KOReader shows.
- **Kosync sign-in and progress:** unchanged (their own `x-auth-user` / `x-auth-key`). Existing
  accounts keep working.
- **CORS:** middleware and the `cors` / `@types/cors` dependencies removed (the UI is same-origin).

## Scope
Fork `dimabutenko/KoInsight`: `apps/server`, `plugins/koinsight.koplugin`, root `package-lock.json`,
a short `CLAUDE.md`.

## Constraints
- Web UI and its API stay unauthenticated until task 04 (two listeners), including
  `GET /syncs/progress` (all progress records).
- Plugin version stays `0.3.0`.
- Add-on manifest, translations and DOCS change in task 06.
- No rate limiting.

## Verification
- Server tests for: password loading, plugin API with no / wrong / right password, open download,
  registration accepted and refused, no password configured, no CORS header.
- Server tests and build pass under Node 22; the built server answers the same checks over HTTP.
- Plugin: Lua syntax check and the header function run with stubs. Not verified on a reader.

## Definition of Done
- Fork changes committed; `ARCHITECTURE.md`, index and `HANDOFF.md` updated. Push only when approved.
