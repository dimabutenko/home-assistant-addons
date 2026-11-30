# 25c — New UI, step 4c: secrets page and settings (draft)

> Draft; refine with `new-task` when it is started (after 25b).

## Goal
Everything the old UI does with secrets and preferences is available in the new UI, so task 26 can remove the old `ui/`.

## Scope (to be detailed)
- Route `#/secrets` (replaces the placeholder): masked view of `secrets.yaml` (names visible, values dots), quick add / delete of one secret (`putSecret`, `deleteSecret`), raw edit with an explicit "Show values" (`secretsFile` / `putSecretsFile`), behaviour of tasks 12/14 (port `maskSecretsText`, name rule, `suggestSecretName`).
- Device-page picker additions deferred from 25a: "Move to secrets" (literal -> `!secret`) and inline "new secret" (uses `suggestSecretName`, `moveToSecret`).
- Settings dialog: theme (exists), default layout of the device page; About exists.
- Optional if the user wants it: pinout drawing for pin fields.

## Constraints
- Secret values only in the explicit raw editor; never logged, never in `localStorage` or the URL; the peer guard is unchanged.

## Verification
- `ng build`, `ng test` (ported `secrets.test.js` cases + page tests), headless Chrome against a local server with a temp data dir.

## Definition of Done
- [ ] As scoped; docs, CHANGELOG, version bump; `00-index.md` and `HANDOFF.md` updated (next: 20 or 26).
