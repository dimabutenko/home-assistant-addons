# 32: The first load of the page

## Goal
Item 10 of the scan.

## Scope
- `Cache-Control: immutable` for the hashed files; lazy loading of the pages that are not the Library.

## Constraints
- `index.html` stays `no-cache`.

## Verification
Sizes of the first load before and after; `ng build`; tests.

## Definition of Done
Tests pass; CHANGELOG.

## Done in 1.6.6
- The routes load the editor, Garlands, Palettes, Sensors and Scan with `loadComponent`; Library and Templates stay in
  the main file. What the routes need from two of those pages moved to `draft.ts` and `leave-scan.ts`.
- `PreloadAllModules`: the other pages are fetched right after the first one is up. So the total downloaded on a first
  visit stays about the same; only what the first screen waits for is smaller. It also keeps an open page working after
  an update of the add-on (its chunks would be gone from the server).
- `WebFiles` (`app/main.py`): `public, max-age=31536000, immutable` for `main-`, `chunk-`, `styles-` and `media/` files
  with a hash, `no-cache` for the rest of the built page. `app/static/` (the texts and the scan scripts) has no hash in
  its names and is served as before.
- First load, raw / estimated compressed (`ng build`): before 1255 + 60 = 1315 kB / 237 kB; after 854 + 60 = 915 kB /
  178 kB, then about 420 kB of chunks. uvicorn does not compress; what ingress does with these files was not checked.
- Run on the dev PC: `ng build`, all tests (new `test_web_files.py`), Edge: every page opens, the editor after a reload,
  the headers as above; the only console error is the missing `favicon.ico` (as before). Not run: Home Assistant,
  ingress, a phone, the Docker image build.
