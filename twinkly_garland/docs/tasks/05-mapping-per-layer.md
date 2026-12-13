# 05: Tree mapping per layer

## Goal
Each layer has its own mapping (front, from the tip, cone, wrapped), so a base can wrap the tree while the top one
spreads from the tip.

## Scope
- `mapping` moves from the effect to the layer (`layered.py`, `main.py` where `render_layout` is called, editor).
- Masks use the layer's mapping; jumps and the far-side shade stay on the physical layout.
- Migration of `wizard.json`: the effect's mapping is copied into every layer (safe to repeat, keeps a backup).

## Constraints
- Migrated effects give identical frames.

## Verification
- Tests for the migration and for two layers with different mappings. Local UI run.

## Definition of Done
- Editable per layer, migration tested, index and `HANDOFF.md` updated.
