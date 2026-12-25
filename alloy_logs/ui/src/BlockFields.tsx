import { ActionButton } from './ActionButton.tsx';
import { FieldInput } from './FieldInput.tsx';
import type { Block } from './model/block.ts';
import { BUTTONS } from './model/controls.ts';
import type { Value } from './model/fields.ts';
import { newChild } from './model/settings.ts';
import type { Child, Form } from './model/settings.ts';
import { Hint } from './Tooltip.tsx';

interface Props {
  block: Block;
  form: Form;
  /** The form as it was opened. */
  initial?: Form;
  /** By slot name, why a block that is not there should be. */
  missing?: Readonly<Record<string, string>>;
  onChange: (form: Form) => void;
}

/** The inputs of the fields of a block and, the same way, of its nested blocks. */
export function BlockFields({ block, form, initial, missing = {}, onChange }: Props) {
  const off = block.disabled(form.values);
  const problems = block.validate(form.values);
  const warnings = block.warnings(form.values);
  // A default chosen for an absent attribute is no change.
  const set = (name: string, value: Value | undefined) => {
    const field = block.fields.find((f) => f.name === name)!;
    const absent = !initial?.values[name];
    onChange({ ...form, values: { ...form.values, [name]: absent && value && field.isDefault(value) ? undefined : value } });
  };
  const setSlot = (name: string, list: Child[]) => onChange({ ...form, children: { ...form.children, [name]: list } });

  return (
    <>
      {block.fields.map((field) => (
        <FieldInput
          key={field.name} field={field} holder={(block.data as { id?: string }).id ?? ''}
          value={form.values[field.name]} initial={initial?.values[field.name]} off={off[field.name]} problem={problems[field.name]}
          warning={warnings[field.name]} onChange={(value) => set(field.name, value)}
        />
      ))}
      {Object.entries(block.slots).map(([name, type]) => {
        const list = form.children[name] ?? [];
        return (
          <section key={name} className="slot">
            <h3>{name}{type.required && ' *'}<Hint about={name} text={type.hint} /></h3>
            {list.map((child, i) => (
              <div key={child.key} className="nested">
                <BlockFields
                  block={child.block} form={child} initial={initial?.children[name]?.find((c) => c.key === child.key)}
                  onChange={(next) => setSlot(name, list.map((c, at) => (at === i ? { ...child, ...next } : c)))}
                />
                <ActionButton
                  control={BUTTONS.removeBlock} noun={name} onClick={() => setSlot(name, list.filter((c) => c !== child))}
                />
              </div>
            ))}
            {!list.length && type.required && <small className="failure">At least one is needed.</small>}
            {!list.length && missing[name] && <small className="warning">{missing[name]}</small>}
            {(type.repeats || !list.length) && (
              <ActionButton control={BUTTONS.addNested} noun={name} onClick={() => setSlot(name, [...list, newChild(name, type)])}>
                {`Add ${name}`}
              </ActionButton>
            )}
          </section>
        );
      })}
    </>
  );
}
