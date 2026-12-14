# 27: Thumbnails: the page keeps them

## Goal
A page opened again shows the pictures at once. Items 2, 3, 5 and 9 of the scan.

## Scope
- Clips kept in the browser (IndexedDB) by the server's key; only the missing ones are asked for.
- Asked in the order shown on the screen (the user's effects first; the sort and the filter count).
- The limit in memory fits all effects and templates on several garlands (600).
- A card that waits shows a still placeholder, not a spinner.

## Constraints
- Works without IndexedDB (private window): as now, in memory. Both pages (Library and Templates).

## Verification
`ng build`, tests; a browser run: reload shows the pictures with no `wizard/clips` request.

## Definition of Done
Tests pass, the browser run done; CHANGELOG, version 1.6.1.
