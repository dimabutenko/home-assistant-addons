import { useState } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { useUnsaved } from './EditFlow.tsx';
import { Fields } from './Fields.tsx';
import { BUTTONS, INPUTS } from './model/controls.ts';
import type { Fields as Values } from './model/edit.ts';
import { STAGES } from './model/stage.ts';
import { TEMPLATES, templateCode } from './model/templates.ts';
import { Hinted } from './Tooltip.tsx';

interface Props {
  /** The text of an added stage; absent: a new one, started from a type. */
  value?: Values;
  /** The indent step of the file. */
  unit: string;
  onDirty: (dirty: boolean) => void;
  /** Returns why it cannot be done. */
  onApply: (fields: Values) => string | undefined;
  onCancel: () => void;
}

/** The text of a stage that is not saved yet; it only goes into the pending changes. */
export function StageForm({ value, unit, onDirty, onApply, onCancel }: Props) {
  const [type, setType] = useState(Object.keys(TEMPLATES)[0]);
  const start = value ?? { comment: '', code: templateCode(type, unit) };
  const [fields, setFields] = useState(start);
  const [reason, setReason] = useState<string>();
  const dirty = fields.comment !== start.comment || fields.code !== start.code;
  useUnsaved(dirty, onDirty);

  return (
    <div className="editor">
      {!value && (
        <Hinted about="Type" text={<><p>{INPUTS.stageType}</p><p>{STAGES[type]?.hint}</p></>} className="field">
          <label>
            Type
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setFields({ ...fields, code: templateCode(e.target.value, unit) });
              }}
            >
              {Object.keys(TEMPLATES).map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <small>{STAGES[type]?.hint}</small>
        </Hinted>
      )}
      <Fields fields={fields} onChange={setFields} />
      {reason && <p className="failure">{reason}</p>}
      <div className="actions">
        <ActionButton
          control={value ? BUTTONS.apply : BUTTONS.add} disabled={!fields.code.trim() || (!!value && !dirty)}
          onClick={() => setReason(onApply(fields))}
        />
        <button type="button" onClick={onCancel}>{dirty ? 'Discard' : 'Cancel'}</button>
      </div>
    </div>
  );
}
