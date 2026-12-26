# 52 — The editor window

**Goal:** `expression` of `stage.drop` and `regex` of relabel rules are built and edited in a popup of blocks. Needs 51.

## Scope
- A pencil icon button as a suffix inside the outlined field (request of the user); it opens a Material dialog. The
  field stays editable by hand.
- Dialog: the chain of blocks, settings of the selected block, **Add** from a searchable list, delete, move, "or",
  capture; `ignore case`; a `raw` expression as text; the result as editable text that follows the blocks; **Apply**,
  **Cancel**.
- Fields that take the editor are marked in the model (a field class). No pencil for a value that is an Alloy
  expression, nor on a field that cannot be edited.
- An unescaped dot in an address: the block says it matches any character and offers **Make it a real dot**.
- Out: sample lines and matching (53), selecting in a line (54), other fields (55, 56), moving the `?` (57).

## Constraints
- Angular Material, the look of task 47; no new dependency. CSP and URL rules of `CLAUDE.md`.
- **Apply** without an edit leaves the field byte for byte.

## Verification
- `cd web && npm test && npm run build`; `python tests/test_addon.py`.
- A browser check in `docs/tasks/52-check/`: open, edit, apply, cancel, keyboard only, light, dark, 390 px, save
  through `alloy validate`, no CSP violation. Screenshots.

## Definition of Done
The checks pass, screenshots sent to the user, `00-index.md` and `HANDOFF.md` updated.
