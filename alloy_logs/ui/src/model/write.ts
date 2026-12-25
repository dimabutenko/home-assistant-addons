// Writes the changed fields and comment of a block into its file. Only the changed attributes are replaced, added or removed by
// their byte ranges; a form never regenerates a block, so everything else stays byte for byte.
import type { ArgData } from './api.ts';
import type { Block, Values } from './block.ts';
import { openElement } from './edit.ts';
import { indentOf, indentUnit, lineStartAt } from './lines.ts';

export interface Changes {
  comment: string;
  values: Values;
}

interface Splice {
  from: number;
  to: number;
  text: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

/** true if the two values are written the same way. */
export const sameValues = (a: Values, b: Values) =>
  Object.keys({ ...a, ...b }).every((name) => a[name]?.text === b[name]?.text && a[name]?.expression === b[name]?.expression);

/** `unit` is the indent step for a text that shows none, the text of a single block without attributes. */
export function writeBlock(source: string, block: Block, { comment, values }: Changes, unit?: string): string {
  const bytes = encoder.encode(source);
  const text = (from: number, to?: number) => decoder.decode(bytes.subarray(from, to));
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const { start, end, commentStart } = block.data;
  const lineStart = (at: number) => lineStartAt(bytes, at);
  /** The position of the line end, the end of the file without one. */
  const lineEnd = (at: number) => {
    const found = bytes.indexOf(10, at);
    return found < 0 ? bytes.length : found;
  };

  // An inner block begins with its name; only attributes have a value behind it.
  const attributes = block.data.args.filter((a) => a.nameStart < a.start);
  const before = block.values();
  const after = block.effective(values);
  const splices: Splice[] = [];
  const added: [string, string][] = [];

  const remove = ({ nameStart, end: stop }: ArgData): Splice => {
    const from = lineStart(nameStart);
    const newline = lineEnd(stop);
    const rest = text(stop, newline);
    if (/\S/.test(text(from, nameStart))) return { from: nameStart, to: stop, text: '' };
    if (!rest.trim()) return { from, to: Math.min(newline + 1, bytes.length), text: '' };
    // A comment behind the value stays.
    const gap = /^[ \t]*(?=\/\/)/.exec(rest);
    return { from: nameStart, to: gap ? stop + gap[0].length : stop, text: '' };
  };

  for (const field of block.fields) {
    const old = before[field.name];
    const value = after[field.name];
    if (old?.text === value?.text && old?.expression === value?.expression) continue;
    const arg = attributes.find((a) => a.name === field.name);
    if (!value) {
      if (arg) splices.push(remove(arg));
    } else if (arg) splices.push({ from: arg.start, to: arg.end, text: field.write(value, arg.raw) });
    else if (!field.isDefault(value)) added.push([field.name, field.write(value)]);
  }

  if (added.length) {
    const outer = indentOf(text(lineStart(start), start));
    const last = attributes.at(-1);
    const own = last && text(lineStart(last.nameStart), last.nameStart);
    const indent = own !== undefined && !/\S/.test(own) ? own : outer + (unit ?? indentUnit(source.split('\n')));
    // Attributes with aligned `=` stay aligned; a block without attributes gets them aligned, as `alloy fmt` writes them.
    const columns = new Set(attributes.map((a) => text(a.nameStart, a.start).indexOf('=')));
    const width = !attributes.length ? Math.max(...added.map(([name]) => name.length))
      : columns.size === 1 ? [...columns][0] - 1 : 0;
    const lines = added.map(([name, code]) => `${indent}${name.padEnd(width)} = ${code}`);

    const anchor = lineEnd(last ? last.end : bytes.indexOf(123, start));
    splices.push(anchor < end - 1
      ? { from: anchor + 1, to: anchor + 1, text: lines.map((l) => l + eol).join('') }
      // A block on one line: its closing brace moves to a line of its own.
      : { from: end - 1, to: end - 1, text: eol + lines.map((l) => l + eol).join('') + outer });
  }

  let result = bytes;
  // From the end, so that the positions in front stay valid.
  for (const { from, to, text: inserted } of splices.sort((a, b) => b.from - a.from)) {
    result = Uint8Array.from([...result.subarray(0, from), ...encoder.encode(inserted), ...result.subarray(to)]);
  }

  const element = { comment: block.data.comment, commentStart, start, end: end + result.length - bytes.length };
  const draft = openElement(decoder.decode(result), element);
  return draft.build({ ...draft.fields, comment });
}
