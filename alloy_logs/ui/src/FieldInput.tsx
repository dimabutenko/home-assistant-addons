import { useContext } from 'react';
import { INPUTS } from './model/controls.ts';
import { MapInput } from './MapInput.tsx';
import { DecimalField, MapField, NumberField, ReferenceField } from './model/fields.ts';
import type { Field, Value } from './model/fields.ts';
import { Choices, ReferenceInput } from './ReferenceInput.tsx';
import { Hint, Hinted } from './Tooltip.tsx';

interface Props {
  field: Field;
  /** The id of the component whose form it is. */
  holder: string;
  value: Value | undefined;
  /** The value as the form was opened. */
  initial?: Value;
  /** Why the field is off. */
  off?: string;
  problem?: string;
  /** Why it may not work; it can be saved. */
  warning?: string;
  onChange: (value: Value | undefined) => void;
}

/** One field of a block form: the input follows the class of the field, an expression is edited as code. */
export function FieldInput({ field, holder, value, initial, off, problem, warning, onChange }: Props) {
  const choices = useContext(Choices);
  const text = value?.text ?? '';
  const expression = !!value?.expression;
  const typed = (next: string) => (next ? { text: next, expression } : undefined);
  const placeholder = value ? '""' : field.default ?? '';

  const options = field.options(value);
  const hint = (
    <>
      <p>{field.hint}</p>
      {options && <dl>{Object.entries(options).filter(([, meaning]) => meaning).map(([o, meaning]) => <div key={o}><dt>{o}</dt><dd>{meaning}</dd></div>)}</dl>}
      {expression && <p>{INPUTS.expression}</p>}
    </>
  );
  /** What the chosen option means. */
  const chosen = options?.[value?.text ?? field.default ?? ''];

  const input = () => {
    if (options) {
      return (
        <select value={value?.text ?? field.default ?? ''} disabled={!!off} onChange={(e) => onChange(typed(e.target.value))}>
          {Object.keys(options).map((o) => <option key={o} value={o}>{o === field.default ? `${o} (default)` : o || 'not set'}</option>)}
        </select>
      );
    }
    if (expression || field.multiline || text.includes('\n')) {
      return (
        <textarea
          className="code" spellCheck={false} rows={text.split('\n').length + (field.multiline ? 1 : 0)} value={text} disabled={!!off}
          placeholder={field.multiline ? placeholder : undefined}
          onChange={(e) => onChange(typed(e.target.value))}
        />
      );
    }
    return (
      <input
        type="text" spellCheck={false} inputMode={field instanceof DecimalField ? 'decimal' : field instanceof NumberField ? 'numeric' : undefined} value={text}
        placeholder={placeholder} disabled={!!off} onChange={(e) => onChange(typed(e.target.value))}
      />
    );
  };

  // References are chosen, unless the expression is of another shape.
  if (field instanceof ReferenceField) {
    const refs = value ? field.refs(value.text) : [];
    if (refs) {
      return (
        <ReferenceInput
          field={field} refs={refs} options={choices(holder, field)} problem={problem}
          onChange={(next) => onChange(field.valueOf(next, initial?.text))}
        />
      );
    }
  }

  if (field instanceof MapField && !expression) {
    return (
      <Hinted about={field.name} text={hint} className={off ? 'field off' : 'field'}>
        <span>{field.name}{field.required && ' *'}</span>
        <MapInput name={field.name} text={text} disabled={!!off} onChange={(next) => onChange(typed(next))} />
        {off && <small>{off}</small>}
        {!off && problem && <small className="failure">{problem}</small>}
        {!off && !problem && warning && <small className="warning">{warning}</small>}
      </Hinted>
    );
  }

  return (
    <Hinted about={field.name} text={hint} className={off ? 'field off' : 'field'}>
      <label>
        {field.name}
        {field.required && ' *'}
        {expression && <em>expression</em>}
        {input()}
      </label>
      {chosen && !off && <small>{chosen}</small>}
      {field.emptyAllowed && !off && (
        <div className="empty-row">
          <label className="empty">
            <input
              type="checkbox" checked={!!value && !expression && !text}
              onChange={(e) => onChange(e.target.checked ? { text: '', expression: false } : undefined)}
            />
            empty string
          </label>
          <Hint about="empty string" text={INPUTS.emptyString} />
        </div>
      )}
      {off && <small>{off}{value && !field.isDefault(value) && ' It is removed on save.'}</small>}
      {!off && problem && <small className="failure">{problem}</small>}
      {!off && !problem && warning && <small className="warning">{warning}</small>}
    </Hinted>
  );
}
