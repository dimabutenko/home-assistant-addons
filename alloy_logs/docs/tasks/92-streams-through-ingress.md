# 92 — Live data through Ingress (0.36.1)

**Goal:** the rates on the lines of the graph and live debugging of a component work through Home Assistant Ingress.
Ticket 352.

## Scope
`nginx.conf`, `tests/test_addon.py`, `config.yaml`, `CHANGELOG.md`, `ARCHITECTURE.md`.

## Constraints
- Only the two streams of Alloy (`/api/v0/web/graph`, `/api/v0/web/debug/`) change; the rest of the API stays compressed.

## Cause
Ingress of Home Assistant compresses a `text/plain` answer (`Content-Encoding: deflate`) and holds the data of a stream
back. On HA 0.36.0, `graph?window=1`, 12 s: without compression 440 bytes, the first after 1.0 s; with
`Accept-Encoding: gzip, deflate` 0 bytes. Its `should_compress` (`components/hassio/http.py` of `home-assistant/core`)
does not compress `application/octet-stream`. Checks on Windows had no Ingress: **check a new stream through Ingress
with a browser's `Accept-Encoding`**.

## Verification
`python tests/test_addon.py`; the real nginx with a stub of Alloy that streams; on HA after the update: the rates and
live debugging in a browser through Ingress.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28)
- `nginx.conf` sends the two streams as `application/octet-stream`. `python tests/test_addon.py` passed.
- Windows, nginx with this config and a stub of Alloy: both streams arrive at once with that type, components keep
  `text/plain`, POST is 403.
- On HA (0.36.0, 65 s) the counts of the graph stream equal the deltas of the counters of `/metrics`: the rates are
  right once they arrive.
- Not verified: the Docker image, HA with 0.36.1.
