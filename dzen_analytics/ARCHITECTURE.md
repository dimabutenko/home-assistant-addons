# DzenAnalytics add-on: architecture

Upstream DzenAnalytics is a browser-only application (IndexedDB + localStorage). The add-on keeps its data on the
add-on's disk so that a cleared cache or a new device needs no new setup.

## Parts
- `server/server.py`: Python standard library, SQLite in `/data/storage.sqlite3`, listens on 127.0.0.1:8098.
  nginx proxies `api/` to it on the ingress port only.
- `web/`: files and patches applied to the upstream source at build time (`web/apply.sh`).
- Direct port 8000 has no login, so it never reaches the server: `api/health` answers `{"mode":"browser"}` there and
  the application stores data in the browser as upstream does.

## Consistency: one revision for the whole storage
- The page loads a snapshot with its revision `rev` and serves all reads from memory.
- Every write sends the `rev` it is based on. The server applies it only if it equals the current one.
- So a page becomes stale as soon as anybody else writes. A stale page cannot write; it shows a blocking notice with a
  Reload button (it opens the start page: reloading an inner page failed in the iOS app), and reloads by itself when it becomes visible again. It never reloads while visible by itself, so two
  visible windows cannot reload each other in a loop.
- Unchanged values are not written, so merely opening the application does not make other pages stale.
- Zenmoney synchronization and sending of changes run under a server lease (`/api/lock`); `pushDiff` first checks
  that the page is not stale. While the lease is held, writes of other pages wait.
- A storage that is unreachable is an error, never a silent fallback to the browser.

## Data
- One value per (database, key); the database is the upstream profile. Transactions are one value `#transactions`.
  `Date`, `Map`, `Set` and non-finite numbers are tagged in JSON.
- localStorage keys of the application (profiles, theme, tour) are mirrored; the selected profile stays per device.
- Migration: while the server has never held a token or transactions, a browser that has them uploads everything.
- The Zenmoney token is stored unencrypted in `/data` and is part of Home Assistant backups (`backup: cold`).

## Personal settings
- The user is `X-Remote-User-Id`, which the Supervisor sets on ingress requests and removes from the browser's ones;
  nginx port 8099 accepts only the Supervisor.
- `server.py` holds the list of personal keys. Their values are in the table `personal` per user; the snapshot lays
  them over the shared values, which are the defaults (`userOwner` has none). A deletion hides the default.
- Personal writes need no current revision and no lease and do not change the revision; the last write wins.
- A request without the header works with the shared values only.
- `calibration` is personal because it depends on the user's off-balance setting; the page recalculates it from the
  Zenmoney cache when it loads.
- Upstream's settings transfer through Zenmoney skips the settings that are personal here, or one user's view would
  overwrite another's.
- The slice list and the active slice are one upstream value, so the choice of slice stays shared, like the list of
  saved views.

## Upstream updates
`web/apply.sh` fails the build if upstream `src/lib/db.ts` changed (checksum), a patch does not apply, or another
file starts to use IndexedDB. Then compare the new upstream code, adjust `web/`, and run the tests.
