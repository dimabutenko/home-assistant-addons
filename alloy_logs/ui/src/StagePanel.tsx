import { Details } from './Details.tsx';
import type { ItemPanelProps } from './itemPanel.ts';
import type { StageData } from './model/api.ts';
import { locate } from './model/chain.ts';
import { createStage } from './model/stage.ts';
import { SidePanel } from './SidePanel.tsx';
import { StageForm } from './StageForm.tsx';

/** A stage is edited as text. */
export function StagePanel({ editor, target, editable, dirty, actions, onAdd, onDirty, onClose, onSaved, onReload }: ItemPanelProps) {
  const { chain, tree, file } = editor;
  if ('place' in target) {
    return (
      <SidePanel key={`add:${target.place.parent}:${target.place.index}`} title="New stage">
        <StageForm unit={chain.unit} onDirty={onDirty} onApply={(fields) => onAdd(target.place, fields)} onCancel={onClose} />
      </SidePanel>
    );
  }
  const found = locate(tree, target.key);
  if (!found) return null;
  const { item } = found;
  const { title, hint } = createStage(chain.blocks([item])[0] as StageData);
  if (item.data) {
    return (
      <Details
        key={`${file.name}:${item.key}`} editable={editable}
        selection={{ title, hint, where: `${file.name}:${item.data.line}`, file, element: item.data }}
        onDirty={onDirty} onClose={onClose} onReload={onReload} onSaved={onSaved} actions={actions}
      />
    );
  }
  return (
    <SidePanel key={item.key} title={title} hint={hint} where="new, not saved" dirty={dirty} onClose={onClose}>
      {actions}
      <StageForm
        value={item.added} unit={chain.unit} onDirty={onDirty} onCancel={onClose}
        onApply={(fields) => editor.apply(chain.edit(tree, item.key, fields))}
      />
    </SidePanel>
  );
}
