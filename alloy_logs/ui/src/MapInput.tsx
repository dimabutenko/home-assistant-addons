import { useState } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { BUTTONS } from './model/controls.ts';
import { mapRows } from './model/fields.ts';

interface Props {
  name: string;
  /** `name=value` with commas between them. */
  text: string;
  disabled: boolean;
  onChange: (text: string) => void;
}

/** A row that is still empty is not part of the text. */
const join = (rows: [string, string][]) => rows.filter(([k, v]) => k || v).map(([k, v]) => `${k}=${v}`).join(', ');

/** A map as a table. A comma separates the pairs and `=` ends a name, so neither can be typed there. */
export function MapInput({ name, text, disabled, onChange }: Props) {
  const [state, setState] = useState(() => ({ text, rows: mapRows(text) }));
  // A text that did not come from these rows replaces them.
  const rows = state.text === text ? state.rows : mapRows(text);
  const change = (next: [string, string][]) => {
    setState({ text: join(next), rows: next });
    onChange(join(next));
  };
  const set = (at: number, pair: [string, string]) => change(rows.map((row, i) => (i === at ? pair : row)));

  return (
    <div>
      {rows.map(([key, value], i) => (
        <div key={i} className="map-row">
          <input
            type="text" spellCheck={false} aria-label={`${name} name`} placeholder="name" value={key} disabled={disabled}
            onChange={(e) => set(i, [e.target.value.replace(/[,=]/g, ''), value])}
          />
          <input
            type="text" spellCheck={false} aria-label={`${name} value`} placeholder='""' value={value} disabled={disabled}
            onChange={(e) => set(i, [key, e.target.value.replace(/,/g, '')])}
          />
          <ActionButton control={BUTTONS.removeRow} onClick={() => change(rows.filter((_, at) => at !== i))} />
        </div>
      ))}
      <ActionButton control={BUTTONS.addRow} onClick={() => change([...rows, ['', '']])} />
    </div>
  );
}
