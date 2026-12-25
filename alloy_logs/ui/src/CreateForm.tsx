import { useMemo, useState } from 'react';
import { useBlockInputs } from './BlockInputs.tsx';
import { EditFlow } from './EditFlow.tsx';
import type { NewComponent } from './model/create.ts';

interface Props {
  component: NewComponent;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: (names: string, id: string) => void;
  onReload: () => void;
}

/** The label, the fields and, for rules, the source that is to use them; then one diff and one save. */
export function CreateForm({ component, onSaved, ...flow }: Props) {
  const [label, setLabel] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [sources] = useState(() => component.sources());
  const { comment, values, dirty, invalid, inputs } = useBlockInputs(component.block, true, true, component.block.initial);
  const problem = component.labelProblem(label);
  const changes = useMemo(
    () => (problem ? [] : component.changes(label, { comment, values }, sourceId)),
    [component, problem, label, comment, values, sourceId],
  );
  const source = sources.find((s) => s.id === sourceId);

  return (
    <EditFlow
      {...flow} changes={changes} dirty={dirty || !!label || !!sourceId} invalid={invalid || !!problem}
      onSaved={() => onSaved(changes.map((c) => c.name).join(' and '), component.id(label))}
    >
      <div className="field">
        <label>
          label *
          <input type="text" spellCheck={false} value={label} onChange={(e) => setLabel(e.target.value)} />
        </label>
        {problem && <small className="failure">{problem}</small>}
      </div>
      {inputs}
      {sources.length > 0 && (
        <div className="field">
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
        </div>
      )}
    </EditFlow>
  );
}
