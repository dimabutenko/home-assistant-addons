# 94 — No nginx errors and warnings for normal use of the pages (0.36.3)

**Goal:** the add-on log gets no `upstream timed out` for a quiet live debugging stream and no
`buffered to a temporary file` for `/pipeline/api/pipeline`. Ticket 354.

## Scope
`nginx.conf`, `tests/test_addon.py`, `config.yaml`, `CHANGELOG.md`. Out: the warning for the request body of a save
(`PUT /pipeline/api/file`), the pages and the backend.

## Constraints
- The set of proxied paths and the read-only Alloy API stay as they are.

## Verification
`python tests/test_addon.py`; nginx on Windows with the repository config and stub upstreams, before and after: a stream
silent for more than 60 s, an answer of 1 MB read slowly, a client that closes a quiet stream.

## Definition of Done
- [x] Checks green, results written here.
- [x] `00-index.md` and `HANDOFF.md` updated.

## Results (2026-12-28)
- `python tests/test_addon.py` passed.
- Windows, nginx 1.31.11, stubs. Before: the warning for the temporary file, the quiet stream cut at 60 s with
  `upstream timed out`. After: an empty log, the stream alive at 90 s, a stream the client left is closed at once,
  1,000,000 bytes arrived.
- `proxy_max_temp_file_size 0` instead of larger buffers: no temporary file at any size of the answer.
- Not verified: the Docker image, HA with 0.36.3, whether Ingress passes on that the browser left a quiet stream.
