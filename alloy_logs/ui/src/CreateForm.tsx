import { useMemo, useState } from 'react';
import { useBlockInputs } from './BlockInputs.tsx';
import { EditFlow } from './EditFlow.tsx';
import { INPUTS } from './model/controls.ts';
import type { NewComponent } from './model/create.ts';
import { Hinted } from './Tooltip.tsx';

interface Props {
  component: NewComponent;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: (names: string, id: string) => void;
  onReload: () => void;
}

/** The label, the form and, for rules, the source that is to use them; then one diff and one save. */
export function CreateForm({ component, onSaved, ...flow }: Props) {
  const [label, setLabel] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [sources] = useState(() => component.sources());
  const { comment, values, children, dirty, invalid, inputs } = useBlockInputs(component.block, {
    commentEditable: true, editable: true, start: component.block.initial, missing: component.block.missing,
  });
  const problem = component.labelProblem(label);
  const changes = useMemo(
    () => (problem ? [] : component.changes(label, { comment, values, children }, sourceId)),
    [component, problem, label, comment, values, children, sourceId],
  );
  const source = sources.find((s) => s.id === sourceId);

  return (
    <EditFlow
      {...flow} changes={changes} dirty={dirty || !!label || !!sourceId} invalid={invalid || !!problem}
      onSaved={() => onSaved(changes.map((c) => c.name).join(' and '), component.id(label))}
    >
      <Hinted about="label" text={INPUTS.label} className="field">
        <label>
          label *
          <input type="text" spellCheck={false} value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        {problem && <small className="failure">{problem}</small>}
      </Hinted>
      {inputs}
      {sources.length > 0 && (
        <Hinted about="Used by the source" text={INPUTS.usedBy} className="field">
          <label>
            Used by the source
            <select value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
              <option value="">none: not connected</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id} disabled={!!s.blocked}>{s.blocked ? `${s.id} (${s.blocked})` : s.id}</option>
              ))}
            </select>
          </label>
          {source?.from && <small>{source.from} will be disconnected from {source.id}. The block itself stays.</small>}
        </Hinted>
      )}
    </EditFlow>
  );
}
