import { useState } from 'react';
import { FieldInput } from './FieldInput.tsx';
import { CommentField } from './Fields.tsx';
import type { Block, Values } from './model/block.ts';
import type { Value } from './model/fields.ts';
import { sameValues } from './model/write.ts';

/** The inputs of any block, built from its fields, and what has been put into them. `start` replaces the values of the block. */
export function useBlockInputs(block: Block, commentEditable: boolean, editable: boolean, start?: Values) {
  const [initial] = useState(() => start ?? block.values());
  const [values, setValues] = useState(initial);
  const [comment, setComment] = useState(block.data.comment);

  const off = block.disabled(values);
  const problems = block.validate(values);
  // A default chosen for an absent attribute is no change.
  const set = (name: string, value: Value | undefined) => {
    const field = block.fields.find((f) => f.name === name)!;
    setValues({ ...values, [name]: !initial[name] && value && field.isDefault(value) ? undefined : value });
  };

  return {
    comment,
    values,
    dirty: comment !== block.data.comment || !sameValues(initial, values),
    invalid: Object.keys(problems).length > 0,
    inputs: (
      <fieldset disabled={!editable}>
        <CommentField value={comment} disabled={!commentEditable} onChange={setComment} />
        {block.fields.map((field) => (
          <FieldInput
            key={field.name} field={field} value={values[field.name]} off={off[field.name]} problem={problems[field.name]}
            onChange={(value) => set(field.name, value)}
          />
        ))}
      </fieldset>
    ),
  };
}
