import { useState } from 'react';
import { BlockFields } from './BlockFields.tsx';
import { CommentField } from './Fields.tsx';
import type { Block } from './model/block.ts';
import { complete, formOf } from './model/settings.ts';
import type { Form } from './model/settings.ts';
import { sameForm } from './model/write.ts';

interface Options {
  commentEditable: boolean;
  editable: boolean;
  /** Replaces the form of the block. */
  start?: Form;
  missing?: Readonly<Record<string, string>>;
}

/** The inputs of any block, built from its declaration, and what has been put into them. */
export function useBlockInputs(block: Block, { commentEditable, editable, start, missing }: Options) {
  const [initial] = useState(() => start ?? formOf(block));
  const [form, setForm] = useState(initial);
  const [comment, setComment] = useState(block.data.comment);

  return {
    comment,
    ...form,
    dirty: comment !== block.data.comment || !sameForm(initial, form),
    invalid: !complete(block, form),
    inputs: (
      <fieldset disabled={!editable}>
        <CommentField value={comment} disabled={!commentEditable} onChange={setComment} />
        <BlockFields block={block} form={form} initial={initial} missing={missing} onChange={setForm} />
      </fieldset>
    ),
  };
}
