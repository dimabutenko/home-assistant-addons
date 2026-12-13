# 06 — Switch the add-on to our image

## Goal
The add-on `koinsight` 0.3.0 runs the image of our fork: web UI through ingress, port 3000 only for
KOReader, optional password. The data of the installed `v0.2.3` survives.

## Scope
- Fork `dimabutenko/KoInsight`: tag `0.3.0` on `master` (builds and publishes the image). No code changes.
- This folder: `config.yaml` (`image`, `version`, `url`, `options`/`schema`, ingress keys,
  `INGRESS_PORT`; remove `webui`, `map`, `stage`), `translations/en.yaml`, `DOCS.md`, `README.md`,
  `CHANGELOG.md`, `ARCHITECTURE.md`, `HANDOFF.md`, task index.

## Decisions
- The password is optional (user, 2026-12-13): empty leaves the KOReader endpoints open, as before.
- Slug, host port 3000 and `DATA_PATH` stay, so the data and the address set on a reader stay.

## Constraints
- Other add-on folders are not touched.
- Order of the release: image published and publicly pullable first, then the manifest is pushed.
- Take a backup of the add-on before updating it. Pushing needs the user's approval.
- Add-on options are not changed from the agent: the user sets the password.

## Verification
- Manifest: YAML parses, `options` match `schema`, `version` equals the top CHANGELOG entry.
- The release workflow run for tag `0.3.0` passes; the image manifest is readable without login.
- On Home Assistant: backup exists; add-on 0.3.0 is started, log without errors, migrations pass;
  book count through the ingress API equals the count before the update; web UI renders through
  ingress; upload of `statistics.sqlite` through ingress; port 3000 returns 404 for `/` and
  `/api/books`; after the user sets a password `/api/plugin/*` answers 401 without it.
- Reader (by the user): reinstall the plugin, enter the password, sync.

## Definition of Done
- Image released, add-on updated and checked as above; index and `HANDOFF.md` updated. What was not
  run is stated in `HANDOFF.md`.
