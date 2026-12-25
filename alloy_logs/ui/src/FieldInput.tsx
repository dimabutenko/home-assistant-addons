import { INPUTS } from './model/controls.ts';
import { EnumField, NumberField } from './model/fields.ts';
import type { Field, Value } from './model/fields.ts';
import { Hint, Hinted } from './Tooltip.tsx';

interface Props {
  field: Field;
  value: Value | undefined;
  /** Why the field is off. */
  off?: string;
  problem?: string;
  onChange: (value: Value | undefined) => void;
}

/** One field of a block form: the input follows the class of the field, an expression is edited as code. */
export function FieldInput({ field, value, off, problem, onChange }: Props) {
  const text = value?.text ?? '';
  const expression = !!value?.expression;
  const typed = (next: string) => (next ? { text: next, expression } : undefined);
  const placeholder = value ? '""' : field.default ?? '';

  const options = field instanceof EnumField && !expression ? field : undefined;
  const hint = (
    <>
      <p>{field.hint}</p>
      {options && <dl>{options.options.map((o) => <div key={o}><dt>{o}</dt><dd>{options.optionHints[o]}</dd></div>)}</dl>}
      {expression && <p>{INPUTS.expression}</p>}
    </>
  );
  /** What the chosen option means. */
  const chosen = options?.optionHints[value?.text ?? field.default ?? ''];

  const input = () => {
    if (field instanceof EnumField && !expression) {
      return (
        <select value={value?.text ?? field.default} disabled={!!off} onChange={(e) => onChange(typed(e.target.value))}>
          {field.options.map((o) => <option key={o} value={o}>{o === field.default ? `${o} (default)` : o}</option>)}
        </select>
      );
    }
    if (expression || text.includes('\n')) {
      return (
        <textarea
          className="code" spellCheck={false} rows={text.split('\n').length} value={text} disabled={!!off}
          onChange={(e) => onChange(typed(e.target.value))}
        />
      );
    }
    return (
      <input
        type="text" spellCheck={false} inputMode={field instanceof NumberField ? 'numeric' : undefined} value={text}
        placeholder={placeholder} disabled={!!off} onChange={(e) => onChange(typed(e.target.value))}
      />
    );
  };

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
    </Hinted>
  );
}
