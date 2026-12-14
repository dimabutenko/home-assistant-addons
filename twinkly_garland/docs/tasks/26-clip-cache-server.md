# 26: Thumbnails: the server keeps them

## Goal
A thumbnail is computed once and again only when what it shows changes (user, 2026-12-14). Items 1 and 5 of the scan.

## Scope
- Clips on disk in `DATA_DIR/clips/`, no expiry, outside of HA backups; bounded in number (600, the oldest used go).
- Key: what is drawn (the effect without name and origin, the layout, the colours of the palettes it names) and the
  code that draws it. A sensor value is not part of the key: a picture keeps the values of the time it was made.
- A picture made while Home Assistant could not be read is not kept.
- `POST api/wizard/clips/keys` returns the keys and the layout without computing anything (for task 27).

## Constraints
- No new dependencies.

## Verification
Tests of the key, the disk cache, the pruning; all tests. Time through ingress after the release.

## Definition of Done
Tests pass; CHANGELOG. Released with task 27 as 1.6.1.

## Done (2026-12-14, released with 27 as 1.6.1)
- Disk format: 4 bytes of frame size, then zlib. The code part of the key is a hash of `app/*.py` without the modules
  that do not draw. A palette counts by its colours. `clip_cached` returns `(frames, key or None)`.
- Run: all tests. Not run: the add-on on Home Assistant, the times through ingress.

## Through ingress (2026-12-14, 1.6.4)
- 122 thumbnails computed before (task 29), 12 a request, from this PC: 1.1 to 1.2 s a garland, the first 12 in 0.1 s,
  2.6 MB of answers uncompressed; their keys alone 0.1 s or less.
