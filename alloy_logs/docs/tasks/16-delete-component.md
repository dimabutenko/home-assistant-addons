# 16 — Delete a component

**Goal:** a component can be deleted from the UI together with the references to it.

## Scope
Remove the block (and the file if nothing else is left in it) and the references in other files, as one save with one diff and a
confirmation that names what gets disconnected. The multi-file save of task 14 learns to remove a file, with backup and restore.

## Constraints
A reference that cannot be removed safely (part of a larger expression) blocks the deletion and says where it is.

## Verification
Go tests for removal and rollback; model tests for the reference removal; headless Edge: delete a connected component.

## Definition of Done
Checks green, committed; the user has seen it.
