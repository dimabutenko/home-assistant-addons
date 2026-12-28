# 03 Personal settings per Home Assistant user (release 1.48.0.2)

**Goal:** two Home Assistant users share one Zenmoney account (joint access). The add-on knows who opened the panel,
keeps personal settings per user, and each user answers upstream's "Who are you in this account?" only once.

## Decisions (agreed with the repository owner)
- The data stays one shared dataset. No upstream profiles (multi-account) work, and no hiding of that interface.
- Identity: the ingress headers `X-Remote-User-Id`, `X-Remote-User-Name`, `X-Remote-User-Display-Name`. Confirm them
  on the real Home Assistant first. nginx port 8099 accepts only the Supervisor, so they can be trusted.
- "Who are you" (`userOwner`) is **not** guessed from the user name: each user picks once. After the update every user
  is asked again; the stored shared value is not inherited.
- Personal: `userOwner`, hiding of other participants' personal accounts (`membersShowForeign`), off-balance
  accounts (`includeOffBalance`), theme and appearance, dashboard layout, columns, header menu, table views,
  remembered filters, hidden amounts, tour. Existing shared values are the defaults of a user without own ones.
- Shared: token, operations, categories, rules, budgets and budget settings, queues of unsent changes,
  synchronization state and settings.
- Personal writes do not change the shared revision and are not rejected as stale (last write wins per key), so one
  user's view settings never make the other user's page stale.
- This is convenience, not access control: both users can read everything. Say so in `DOCS.md`.

## Scope
`server/server.py`, `web/serverStorage.ts`, `web/serverDb.ts`, tests, `config.yaml`, `CHANGELOG.md`, `DOCS.md`,
`ARCHITECTURE.md`. Direct port 8000 is unchanged.

## To check while implementing
- The exact list of personal keys: the `meta` keys and localStorage keys of upstream (start from the stores in
  `src/store/`; upstream marks two fields personal in `src/store/cloudSettingsFields.ts`).
- No shared stored value depends on a personal one (budget mirror, calibration, feed stamp). Otherwise two users
  would rewrite it in turns and make each other stale.
- Backup, restore, "delete local data" and the clearing of members keep working with personal keys.
- The panel is visible to administrators only by default. If the second user is not one, ask the owner before
  setting `panel_admin: false`.

## Verification
Server unit tests; `tests/e2e.mjs` extended with two users (header set by the test web server): separate "Who are
you" and theme, a personal write leaves the other user's page usable, a shared write still makes it stale. Upstream
build with `web/apply.sh` and upstream tests.

## Definition of Done
Each user sees their own settings on any device without choosing again; the data is shared; tests pass; on Home
Assistant both users are recognized.
