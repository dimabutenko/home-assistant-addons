import { useMemo, useState } from 'react';
import { useBlockInputs } from './BlockInputs.tsx';
import { EditFlow } from './EditFlow.tsx';
import type { FileData } from './model/api.ts';
import type { Block } from './model/block.ts';
import { ComponentBlock } from './model/component.ts';
import { openElement } from './model/edit.ts';
import { writeBlock } from './model/write.ts';

interface Props {
  file: FileData;
  block: Block;
  editable: boolean;
  onDirty: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
  onReload: () => void;
}

/** The form of a saved block: review and save. */
export function BlockForm({ file, block, editable, ...flow }: Props) {
  const [base] = useState(file);
  const [commentEditable] = useState(() => openElement(file.source, block.data).commentEditable);
  const { comment, values, children, dirty, invalid, inputs } = useBlockInputs(block, {
    commentEditable, editable, missing: block instanceof ComponentBlock ? block.missing : undefined,
  });
  const content = useMemo(
    () => writeBlock(base.source, block, { comment, values, children }),
    [base, block, comment, values, children],
  );

  if (!editable) return <div className="editor">{inputs}</div>;
  return (
    <EditFlow {...flow} changes={[{ name: base.name, before: base, content }]} dirty={dirty} invalid={invalid}>
      {inputs}
    </EditFlow>
  );
}
