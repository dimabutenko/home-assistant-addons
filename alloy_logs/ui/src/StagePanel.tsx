import { useState } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { BlockForm } from './BlockForm.tsx';
import { Details } from './Details.tsx';
import { DraftForm } from './DraftForm.tsx';
import type { ItemPanelProps } from './itemPanel.ts';
import type { StageData } from './model/api.ts';
import { locate } from './model/chain.ts';
import { BUTTONS } from './model/controls.ts';
import { draft } from './model/draft.ts';
import { startForm } from './model/settings.ts';
import { createStage, draftStage } from './model/stage.ts';
import { NewStage } from './NewStage.tsx';
import { SidePanel } from './SidePanel.tsx';
import { StageForm } from './StageForm.tsx';

/** A stage is edited in the form of its type, saved or not; without one, as text. */
export function StagePanel({ editor, target, editable, dirty, actions, onAdd, onDirty, onClose, onSaved, onReload }: ItemPanelProps) {
  const { chain, tree, file } = editor;
  /** The key of the stage that is shown as text. */
  const [asText, setAsText] = useState<number>();
  if ('place' in target) {
    return (
      <NewStage
        key={`add:${target.place.parent}:${target.place.index}`} unit={chain.unit} dirty={dirty} onDirty={onDirty}
        onClose={onClose} onAdd={(added) => onAdd(target.place, added)}
      />
    );
  }
  const found = locate(tree, target.key);
  if (!found) return null;
  const { item } = found;
  const stage = createStage(chain.blocks([item])[0] as StageData);
  const { title, hint } = stage;
  const text = asText === item.key;
  const toText = !dirty && (
    <div className="actions">
      <ActionButton control={BUTTONS.source} onClick={() => setAsText(item.key)} />
    </div>
  );

  if (item.data) {
    const form = stage.hasForm;
    if (!form || text) {
      return (
        <Details
          key={`${file.name}:${item.key}`} editable={editable}
          selection={{ title, hint, where: `${file.name}:${item.data.line}`, file, element: item.data }}
          onDirty={onDirty} onClose={onClose} onReload={onReload} onSaved={onSaved} actions={actions}
          onSettings={form ? () => setAsText(undefined) : undefined}
        />
      );
    }
    return (
      <SidePanel
        key={`${file.name}:${file.hash}:${item.key}`} title={title} hint={hint} where={`${file.name}:${item.data.line}`}
        dirty={dirty} onClose={onClose}
      >
        {toText}
        {actions}
        <BlockForm
          file={file} block={stage} editable={editable} onDirty={onDirty} onCancel={onClose} onReload={onReload}
          onSaved={() => onSaved(file.name)}
        />
      </SidePanel>
    );
  }

  const added = item.added!;
  const block = createStage({ ...stage.data, args: added.args ?? [] });
  // A stage that was edited as text has no form any more.
  const origin = text ? undefined : added.origin;
  const type = stage.data.type;
  return (
    <SidePanel key={item.key} title={title} hint={hint} where="new, not saved" dirty={dirty} onClose={onClose}>
      {origin && toText}
      {actions}
      {origin ? (
        <DraftForm
          key={`${added.comment}\n${added.code}`} block={block}
          start={{ values: block.values(), children: added.children ?? startForm(block, {}).children }}
          onDirty={onDirty} onCancel={onClose}
          onApply={(changes) => editor.apply(chain.edit(tree, item.key, draft(origin, () => draftStage(type, origin), changes, chain.unit)))}
        />
      ) : (
        <StageForm
          value={added} onDirty={onDirty} onCancel={onClose}
          onApply={(fields) => editor.apply(chain.edit(tree, item.key, fields))}
        />
      )}
    </SidePanel>
  );
}
