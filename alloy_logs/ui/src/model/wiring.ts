// The connections between components. Only the file of the referring component is changed, and only its attribute.
import type { FileData } from './api.ts';
import type { FileChange } from './change.ts';
import type { ComponentBlock } from './component.ts';
import type { ReferenceField } from './fields.ts';
import { writeBlock } from './write.ts';

/** A component and the file it is in. */
export interface Placed {
  block: ComponentBlock;
  file: FileData;
}

/** The file of the component with `refs` in the attribute. */
export function rewire({ block, file }: Placed, field: ReferenceField, refs: readonly string[]): FileChange {
  const values = block.values();
  values[field.name] = field.valueOf(refs, values[field.name]?.text);
  const content = writeBlock(file.source, block, { comment: block.data.comment, values });
  return { name: file.name, before: file, content };
}
