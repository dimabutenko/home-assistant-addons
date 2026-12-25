import { useMemo, useState } from 'react';
import { EditFlow } from './EditFlow.tsx';
import { FieldInput } from './FieldInput.tsx';
import { CommentField } from './Fields.tsx';
import type { FileData } from './model/api.ts';
import type { Block } from './model/block.ts';
import { openElement } from './model/edit.ts';
import type { Value } from './model/fields.ts';
import { sameValues, writeBlock } from './model/write.ts';

interface Props {
  file: FileData;
  block: Block;
  editable: boolean;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
  onReload: () => void;
}

/** The form of any block, built from its fields. */
export function BlockForm({ file, block, editable, ...flow }: Props) {
  const [base] = useState(file);
  const [initial] = useState(() => block.values());
  const [values, setValues] = useState(initial);
  const [comment, setComment] = useState(block.data.comment);
  const [commentEditable] = useState(() => openElement(file.source, block.data).commentEditable);

  const content = useMemo(() => writeBlock(base.source, block, { comment, values }), [base, block, comment, values]);
  const dirty = comment !== block.data.comment || !sameValues(initial, values);
  const off = block.disabled(values);
  const problems = block.validate(values);

  // A default chosen for an absent attribute is no change.
  const set = (name: string, value: Value | undefined) => {
    const field = block.fields.find((f) => f.name === name)!;
    setValues({ ...values, [name]: !initial[name] && value && field.isDefault(value) ? undefined : value });
  };
  const inputs = (
    <fieldset disabled={!editable}>
      <CommentField value={comment} disabled={!commentEditable} onChange={setComment} />
      {block.fields.map((field) => (
        <FieldInput
          key={field.name} field={field} value={values[field.name]} off={off[field.name]} problem={problems[field.name]}
          onChange={(value) => set(field.name, value)}
        />
      ))}
    </fieldset>
  );

  if (!editable) return <div className="editor">{inputs}</div>;
  return (
    <EditFlow {...flow} file={base} content={content} dirty={dirty} invalid={Object.keys(problems).length > 0}>
      {inputs}
    </EditFlow>
  );
}
