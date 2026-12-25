import { BlockForm } from './BlockForm.tsx';
import { DraftForm } from './DraftForm.tsx';
import type { ItemPanelProps } from './itemPanel.ts';
import type { NodeData } from './model/api.ts';
import { locate } from './model/chain.ts';
import { draft, emptyOrigin, originNode } from './model/draft.ts';
import { RULE_HINT, Rule } from './model/rule.ts';
import { SidePanel } from './SidePanel.tsx';

const create = (data: NodeData) => new Rule(data);

/** A rule is edited in its form, saved or not. */
export function RulePanel({ editor, target, editable, dirty, actions, onAdd, onDirty, onClose, onSaved, onReload }: ItemPanelProps) {
  const { chain, tree, file } = editor;
  if ('place' in target) {
    const origin = emptyOrigin('rule');
    return (
      <SidePanel key={`add:${target.place.index}`} title="New rule" hint={RULE_HINT}>
        <DraftForm
          fresh block={create(originNode(origin))} onDirty={onDirty} onCancel={onClose}
          onApply={(changes) => onAdd(target.place, draft(origin, create, changes, chain.unit))}
        />
      </SidePanel>
    );
  }
  const found = locate(tree, target.key);
  if (!found) return null;
  const { item } = found;
  const rule = create(chain.blocks([item])[0]);
  if (item.data) {
    return (
      <SidePanel key={`${file.name}:${file.hash}:${item.key}`} title={rule.title} hint={rule.hint} where={`${file.name}:${item.data.line}`}
        dirty={dirty} onClose={onClose}
      >
        {actions}
        <BlockForm
          file={file} block={rule} editable={editable} onDirty={onDirty} onCancel={onClose} onReload={onReload}
          onSaved={() => onSaved(file.name)}
        />
      </SidePanel>
    );
  }
  const added = item.added!;
  return (
    <SidePanel key={item.key} title={rule.title} hint={rule.hint} where="new, not saved" dirty={dirty} onClose={onClose}>
      {actions}
      <DraftForm
        key={`${added.comment}\n${added.code}`} block={rule} onDirty={onDirty} onCancel={onClose}
        onApply={(changes) => editor.apply(chain.edit(tree, item.key, draft(added.origin!, create, changes, chain.unit)))}
      />
    </SidePanel>
  );
}
