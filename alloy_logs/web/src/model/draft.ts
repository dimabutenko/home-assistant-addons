// The text of a block that is not in a file yet: a new one, a copy, or one that was changed in the form before its first save.
// Such a block is edited like a saved one: the changes are written into the text it started from.
import type { ArgData, NodeData } from './api.ts';
import type { Block } from './block.ts';
import { byteLength, openElement } from './edit.ts';
import type { Fields } from './edit.ts';
import { writeBlock } from './write.ts';
import type { Changes } from './write.ts';

/** A block without comment and indentation, with the places of its attributes in that text. */
export interface Origin {
  code: string;
  args: ArgData[];
}

export interface Added extends Fields {
  /** For a block that has a form: its attributes as `code` has them, and the text they are written into. */
  args?: ArgData[];
  origin?: Origin;
  /** The nested blocks of its form; they are written into `origin` again on each change. */
  children?: Changes['children'];
}

export const emptyOrigin = (name: string): Origin => ({ code: `${name} {\n}`, args: [] });

/** The text of a saved block, taken out of its file. */
export function originOf(source: string, data: NodeData): Origin {
  const code = openElement(source, data).fields.code;
  const bytes = new TextEncoder().encode(source);
  const decoder = new TextDecoder();
  const lines = data.raw.replace(/\r\n/g, '\n').split('\n');
  const cut = code.split('\n').map((line, i) => lines[i].length - line.length);
  /** The same place in the text without indentation. */
  const at = (offset: number) => {
    const before = decoder.decode(bytes.subarray(data.start, offset)).replace(/\r\n/g, '\n');
    const removed = cut.slice(0, before.split('\n').length).reduce((sum, n) => sum + n, 0);
    return byteLength(before) - removed;
  };
  return { code, args: data.args.map((a) => ({ name: a.name, raw: a.raw, start: at(a.start), end: at(a.end), nameStart: at(a.nameStart) })) };
}

/** The block that a text holds, as a form takes it. */
export const originNode = ({ code, args }: Origin): NodeData =>
  ({ comment: '', commentStart: 0, line: 0, start: 0, end: byteLength(code), raw: code, args });

/** `origin` with the changes of a form; `unit` is the indent step of the file the block goes into. */
export function draft(origin: Origin, create: (data: NodeData) => Block, { comment, values, children }: Changes, unit: string): Added {
  const block = create(originNode(origin));
  const code = writeBlock(origin.code, block, { comment: '', values, children }, unit);
  const after = block.effective(values);
  const args = block.fields.flatMap((field) => {
    const value = after[field.name];
    const old = origin.args.find((a) => a.name === field.name);
    return value && (old || !field.isDefault(value))
      ? [{ name: field.name, raw: field.write(value, old?.raw), start: 0, end: 0, nameStart: 0 }]
      : [];
  });
  return { comment, code, args, origin, children };
}
