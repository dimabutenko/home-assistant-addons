import { useState } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { useBlockInputs } from './BlockInputs.tsx';
import { useUnsaved } from './EditFlow.tsx';
import type { Block } from './model/block.ts';
import { BUTTONS } from './model/controls.ts';
import type { Form } from './model/settings.ts';
import type { Changes } from './model/write.ts';

interface Props {
  block: Block;
  /** true: the block is not in the pending changes yet. */
  fresh?: boolean;
  /** The form as it was left; without it, that of the block. */
  start?: Form;
  onDirty: (dirty: boolean) => void;
  /** Returns why it cannot be done. */
  onApply: (changes: Changes) => string | undefined;
  onCancel: () => void;
}

/** The form of a block that is not saved yet; it only goes into the pending changes. */
export function DraftForm({ block, fresh, start, onDirty, onApply, onCancel }: Props) {
  const { comment, values, children, dirty, invalid, inputs } = useBlockInputs(block, { commentEditable: true, editable: true, start });
  const [reason, setReason] = useState<string>();
  useUnsaved(dirty, onDirty);

  return (
    <div className="editor">
      {inputs}
      {reason && <p className="failure">{reason}</p>}
      <div className="actions">
        <ActionButton
          control={fresh ? BUTTONS.add : BUTTONS.apply} disabled={invalid || (!fresh && !dirty)}
          onClick={() => setReason(onApply({ comment, values, children }))}
        />
        <button type="button" onClick={onCancel}>{dirty ? 'Discard' : 'Cancel'}</button>
      </div>
    </div>
  );
}
