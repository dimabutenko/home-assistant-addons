import { useState } from 'react';
import { DraftForm } from './DraftForm.tsx';
import { readableName } from './model/block.ts';
import { INPUTS } from './model/controls.ts';
import { draft } from './model/draft.ts';
import type { Added } from './model/draft.ts';
import { startForm } from './model/settings.ts';
import { STAGES, draftStage, newOrigin } from './model/stage.ts';
import { SidePanel } from './SidePanel.tsx';
import { StageForm } from './StageForm.tsx';
import { Hinted } from './Tooltip.tsx';

const GROUPS = ['Parse', 'Change', 'Labels', 'Filter', 'Metrics'] as const;
const CODE = 'empty';

interface Props {
  /** The indent step of the file. */
  unit: string;
  dirty: boolean;
  onDirty: (dirty: boolean) => void;
  /** Returns why it cannot be done. */
  onAdd: (added: Added) => string | undefined;
  onClose: () => void;
}

/** A new stage: its type, then the form of the type, or an empty text. */
export function NewStage({ unit, dirty, onDirty, onAdd, onClose }: Props) {
  const [type, setType] = useState('regex');
  const hint = STAGES[type]?.hint;
  // A required block is in the form from the start.
  const fresh = type === CODE ? undefined : draftStage(type, newOrigin(type, {}, unit));

  return (
    <SidePanel title="New stage" dirty={dirty} onClose={onClose}>
      <div className="editor">
        <Hinted about="Type" text={<><p>{INPUTS.stageType}</p>{hint && <p>{hint}</p>}</>} className="field">
          <label>
            Type
            <select value={type} disabled={dirty} onChange={(e) => setType(e.target.value)}>
              {GROUPS.map((group) => (
                <optgroup key={group} label={group}>
                  {Object.entries(STAGES).filter(([, d]) => d.group === group).map(([name]) => <option key={name} value={name}>{readableName(name)}</option>)}
                </optgroup>
              ))}
              <optgroup label="Code">
                <option value={CODE}>{CODE}</option>
              </optgroup>
            </select>
          </label>
          {hint && <small>{hint}</small>}
        </Hinted>
      </div>
      {!fresh
        ? <StageForm onDirty={onDirty} onApply={onAdd} onCancel={onClose} />
        : (
          <DraftForm
            key={type} fresh block={fresh} start={startForm(fresh, fresh.values())} onDirty={onDirty} onCancel={onClose}
            onApply={(changes) => {
              const origin = newOrigin(type, changes.values, unit);
              return onAdd(draft(origin, () => draftStage(type, origin), changes, unit));
            }}
          />
        )}
    </SidePanel>
  );
}
