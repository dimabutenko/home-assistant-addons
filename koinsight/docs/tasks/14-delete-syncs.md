# 14 — Delete progress sync records

## Goal
Old or wrong records of "Progress syncs" can be deleted from the web UI (upstream issues #26, #100).

## Scope
- Fork: server and web. A delete button with a confirmation modal on each record.
- The delete route belongs to the ingress listener only, like the list; it must not exist on the
  published port.
- A reader that syncs the book again creates the record again; the modal says so.
- KOReader accounts are not deleted. No database or plugin change.

## Verification
- `npm run build`, type check, `npm test --workspace=server` (route test, including the split
  listeners); delete in a headless browser at phone and desktop width.

## Definition of Done
- Small commit; index, `HANDOFF.md` updated; what was not run stated.
