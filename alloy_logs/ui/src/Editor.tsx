import { useMemo, useState } from 'react';
import { EditFlow } from './EditFlow.tsx';
import { Fields } from './Fields.tsx';
import type { FileData } from './model/api.ts';
import { openElement } from './model/edit.ts';
import type { Element } from './model/edit.ts';

interface Props {
  file: FileData;
  element: Element;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
  onReload: () => void;
}

/** The comment and the code of one element as text. */
export function Editor({ file, element, ...flow }: Props) {
  const [base] = useState(file);
  const [draft] = useState(() => openElement(file.source, element));
  const [fields, setFields] = useState(draft.fields);

  const content = useMemo(() => draft.build(fields), [draft, fields]);
  const dirty = fields.comment !== draft.fields.comment || fields.code !== draft.fields.code;

  return (
    <EditFlow {...flow} changes={[{ name: base.name, before: base, content }]} dirty={dirty} invalid={fields.code.trim() === ''}>
      <Fields fields={fields} commentEditable={draft.commentEditable} onChange={setFields} />
    </EditFlow>
  );
}
