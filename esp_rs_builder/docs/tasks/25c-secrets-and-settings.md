# 25c — New UI, step 4c: secrets page and settings

> Needs 25a (device page, DONE) and 25b (install and jobs, DONE). Status: see `00-index.md`. Last UI task before 26 (remove the old `ui/`).

## Goal
Everything the old UI does with secrets and preferences is available in the new UI, so task 26 can remove the old `ui/`.

## Scope
Client-side only (no server change); the API client already has `secretNames`, `putSecret`, `deleteSecret`, `secretsFile`, `putSecretsFile`.

1. **Pure helpers.** `maskSecretsText`, `suggestSecretName`, `moveToSecret`, `validSecretName`, `secretCompletion` are already ported in `web/src/app/device/secrets.ts` (task 25a) with `secrets.spec.ts`. This task only checks that the spec still covers the old `ui/test/secrets.test.js` cases and adds what is missing.
2. **Route `#/secrets`** (replaces the placeholder; lazy, `pages/secrets.ts|html|scss`):
   - hint (values live on the server only, are used as `!secret name`);
   - *Add secret* form (name rule `[A-Za-z0-9_]{1,64}`, `file` reserved, value masked). An existing name asks to confirm the replacement;
   - list of stored names (`secretNames`) with a delete button each (confirmation; the message says devices that use the secret stop validating);
   - the file view: the raw file is read once, shown **masked** (`maskSecretsText`); *Show values* makes it editable; *Save* -> `putSecretsFile` (server errors shown); *Revert*. Add / delete are blocked while there are unsaved edits; leaving the page with unsaved edits asks first (leave guard); a file that cannot be read is never editable (saving would overwrite it blind);
   - the values are kept in memory only while the page lives and are wiped on leave.
3. **Device-page picker** (`device/field.*`): the secret select gets *new secret...* (inline name + masked value + Create; name suggested with `suggestSecretName`, uniqueness re-checked against a fresh `secretNames`), and a literal value gets *Move to secrets* (stores the literal with `putSecret`, then `moveToSecret`). Both refuse to rewrite the model when the YAML text changed during the request (as the old UI did).
4. **Settings dialog** (`shared/settings-dialog.ts`): next to the theme, the **default layout of the device page** (Form / Split / YAML; kept in `localStorage` like the theme; the URL `?layout=` still wins) and a link to the Secrets page. About already exists.
- Out of scope: pinout drawing for pin fields (not requested; deferred, noted in `UI_PARITY.md`), per-device secrets, encryption at rest, showing which devices use a secret.

## Constraints
- Secret values only appear in the raw editor after the page loaded the file; never logged, never in `localStorage`, never in the URL; no value in a notification text. The peer guard of the server is unchanged.
- `localStorage` gets only the layout preference.
- Same UI rules as 25a/25b (`web/README.md`): hash routing, relative URLs, tokens, no hard-coded board/component names.
- No new dependency.

## Verification
- `npx ng build` (budgets) and `npx ng test --watch=false`: ported helper cases, secrets page tests with a fake `fetch` (list, add, replace confirm, delete, masked view, show/edit/save, dirty blocks, unreadable file), field tests (new secret, move to secrets, stale text), settings layout preference.
- Headless Chrome against a local `builder-server` with a temp data folder (scripts in the scratchpad, not committed; never print values): secrets page flows, device-page picker and Move to secrets, default layout, no value in `localStorage` / URL.
- Before relying on build-history ids: rebuild `builder-server` and re-check the job-id collision noted in `HANDOFF.md` (task 25b), plus `cargo test --workspace`.

## Definition of Done
- [x] As scoped; `ng build` and `ng test` pass; `cargo test --workspace` run.
- [x] `ARCHITECTURE.md` ("Secrets page and settings (task 25c)"), `web/README.md`, `docs/UI_PARITY.md` rows, `CHANGELOG.md`, `config.yaml` version bump (0.15.0).
- [x] `00-index.md` and `HANDOFF.md` updated (next: 20 or 26) with an honest list of what was not run.
