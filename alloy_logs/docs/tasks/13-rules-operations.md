# 13 — Add, delete, copy and drag rules

**Goal:** the tiles of the rules page can be dragged to another place, added, copied and deleted; all changes are one diff.

## Scope
Make `model/chain.ts` generic over ordered child blocks (refactoring commit, its tests stay), then use it for rules. One
pending-changes flow for stages and rules (`App.tsx` has the stage one; move it out, do not copy it).

## Constraints
No new dependencies (native drag and drop or what the stage graph already uses). A rule moves with its comment. A change that is
taken back gives the original bytes.

## Verification
Model tests for the operations on rules; `npm test`, `npm run build`, `tests/test_addon.py`; headless Edge: drag, add, copy,
delete, undo, save.

## Definition of Done
Checks green, committed; the user has seen it.
