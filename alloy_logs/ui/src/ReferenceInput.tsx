import { createContext } from 'react';
import { ForwardField } from './model/fields.ts';
import type { ReferenceField } from './model/fields.ts';
import { Hinted } from './Tooltip.tsx';

/** What the references of a form can be chosen from. */
export const Choices = createContext<(holder: string, field: ReferenceField) => string[]>(() => []);

interface Props {
  field: ReferenceField;
  refs: string[];
  options: string[];
  problem?: string;
  onChange: (refs: string[]) => void;
}

/** A tick box per receiver for a list, a choice list for one reference. */
export function ReferenceInput({ field, refs, options, problem, onChange }: Props) {
  // What is named already stays in the list, even if this page does not know it.
  const all = [...new Set([...options, ...refs])];
  const title = `${field.name}${field.required ? ' *' : ''}`;

  return (
    <Hinted about={field.name} text={<p>{field.hint}</p>} className="field">
      {field instanceof ForwardField ? (
        <fieldset className="references">
          <legend>{title}</legend>
          {all.map((ref) => (
            <label key={ref}>
              <input
                type="checkbox" checked={refs.includes(ref)}
                onChange={(e) => onChange(e.target.checked ? field.plug(refs, ref) : refs.filter((r) => r !== ref))}
              />
              {ref}
            </label>
          ))}
          {!all.length && <small>No block here can receive it.</small>}
        </fieldset>
      ) : (
        <label>
          {title}
          <select value={refs[0] ?? ''} onChange={(e) => onChange(e.target.value ? [e.target.value] : [])}>
            <option value="">none</option>
            {all.map((ref) => <option key={ref} value={ref}>{ref}</option>)}
          </select>
        </label>
      )}
      {problem && <small className="failure">{problem}</small>}
    </Hinted>
  );
}
