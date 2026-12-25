// Writes the changed fields and comment of a block into its file. Only the changed attributes are replaced, added or removed by
// their byte ranges; a form never regenerates a block, so everything else stays byte for byte.
import type { NodeData } from './api.ts';
import type { Block, Values } from './block.ts';
import { openElement } from './edit.ts';
import { blank, indentOf, indentUnit, lineStartAt } from './lines.ts';
import { SettingsBlock, blankSettings } from './settings.ts';
import type { Child, Form } from './settings.ts';

export interface Changes {
  comment: string;
  values: Values;
  /** The nested blocks by slot, as they are to be; a slot that is not named stays as it is. */
  children?: Form['children'];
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

/** true if the two forms are written the same way, their nested blocks included. */
export const sameForm = (a: Form, b: Form): boolean =>
  sameValues(a.values, b.values) && Object.keys({ ...a.children, ...b.children }).every((name) => {
    const one = a.children[name] ?? [];
    const other = b.children[name] ?? [];
    return one.length === other.length && one.every((child, i) => child.key === other[i].key && sameForm(child, other[i]));
  });

/** `unit` is the indent step for a text that shows none, the text of a single block without attributes. */
export function writeBlock(source: string, block: Block, { comment, values, children }: Changes, unit?: string): string {
  const bytes = encoder.encode(source);
  const text = (from: number, to?: number) => decoder.decode(bytes.subarray(from, to));
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const step = unit ?? indentUnit(source.split('\n'));
  const { start, end, commentStart } = block.data;
  const lineStart = (at: number) => lineStartAt(bytes, at);
  /** The position of the line end, the end of the file without one. */
  const lineEnd = (at: number) => {
    const found = bytes.indexOf(10, at);
    return found < 0 ? bytes.length : found;
  };
  const splices: Splice[] = [];

  /** Takes a statement out: an attribute or a nested block. */
  const remove = ({ nameStart, end: stop }: { nameStart: number; end: number }): Splice => {
    const from = lineStart(nameStart);
    const newline = lineEnd(stop);
    const rest = text(stop, newline);
    if (/\S/.test(text(from, nameStart))) return { from: nameStart, to: stop, text: '' };
    if (!rest.trim()) return { from, to: Math.min(newline + 1, bytes.length), text: '' };
    // A comment behind the value stays.
    const gap = /^[ \t]*(?=\/\/)/.exec(rest);
    return { from: nameStart, to: gap ? stop + gap[0].length : stop, text: '' };
  };

  /** A removed nested block takes the blank line that separated it along. */
  const removeBlock = (data: NodeData): Splice => {
    const splice = remove({ nameStart: data.start, end: data.end });
    if (!splice.from || splice.to <= data.end) return splice;
    const above = lineStart(splice.from - 1);
    const next = text(splice.to, lineEnd(splice.to)).trim();
    return blank(text(above, splice.from)) && (!next || next === '}') ? { ...splice, from: above } : splice;
  };

  /** The text of a new nested block, written like a change of an empty one. */
  const render = (child: Child, indent: string) => {
    const fresh = blankSettings(child.block.name, child.block.slotType);
    const origin = fresh.data.raw.replace(/\n/g, eol);
    const data = { ...fresh.data, end: encoder.encode(origin).length, raw: origin };
    const written = writeBlock(origin, new SettingsBlock(fresh.name, fresh.slotType, data),
      { comment: '', values: child.values, children: child.children }, step);
    return written.split(eol).map((line) => (line ? indent + line : line)).join(eol);
  };

  const collect = (own: Block, now: Values, nested: Form['children']) => {
    const { data } = own;
    // An inner block begins with its name; only attributes have a value behind it.
    const attributes = data.args.filter((a) => a.nameStart < a.start);
    const before = own.values();
    const after = own.effective(now);
    const added: [string, string][] = [];
    let removed = 0;

    for (const field of own.fields) {
      const old = before[field.name];
      const value = after[field.name];
      if (old?.text === value?.text && old?.expression === value?.expression) continue;
      const arg = attributes.find((a) => a.name === field.name);
      if (!value) {
        if (arg) {
          splices.push(remove(arg));
          removed++;
        }
      } else if (arg) splices.push({ from: arg.start, to: arg.end, text: field.write(value, arg.raw) });
      else if (!field.isDefault(value)) added.push([field.name, field.write(value)]);
    }

    const outer = indentOf(text(lineStart(data.start), data.start));
    const last = attributes.at(-1);
    const first = last && text(lineStart(last.nameStart), last.nameStart);
    const inner = first !== undefined && !/\S/.test(first) ? first : outer + step;

    const blocks: Child[] = [];
    for (const [name, list] of Object.entries(nested)) {
      const saved = own.nested(name);
      for (const old of saved) {
        const child = list.find((c) => c.saved && c.key === old.start);
        if (child) collect(child.block, child.values, child.children);
        else {
          splices.push(removeBlock(old));
          removed++;
        }
      }
      blocks.push(...list.filter((c) => !c.saved));
    }
    if (!added.length && !blocks.length) return;

    // Attributes with aligned `=` stay aligned; a block without attributes gets them aligned, as `alloy fmt` writes them.
    const columns = new Set(attributes.map((a) => text(a.nameStart, a.start).indexOf('=')));
    const width = !attributes.length ? Math.max(0, ...added.map(([name]) => name.length))
      : columns.size === 1 ? [...columns][0] - 1 : 0;
    const lines = added.map(([name, code]) => `${inner}${name.padEnd(width)} = ${code}${eol}`).join('');
    // A blank line between a nested block and what is above it.
    const filled = data.args.length - removed + added.length > 0;
    const below = blocks.map((child, i) => `${filled || i ? eol : ''}${render(child, inner)}${eol}`).join('');

    const brace = data.end - 1;
    const anchor = lineEnd(last ? last.end : bytes.indexOf(123, data.start));
    if (anchor >= brace) {
      // A block on one line: its closing brace moves to a line of its own.
      splices.push({ from: brace, to: brace, text: eol + lines + below + outer });
      return;
    }
    if (lines) splices.push({ from: anchor + 1, to: anchor + 1, text: lines });
    if (below) splices.push({ from: lineStart(brace), to: lineStart(brace), text: below });
  };

  collect(block, values, children ?? {});

  let result = bytes;
  // From the end, so that the positions in front stay valid; of two insertions at one place the first collected stays first.
  for (const { from, to, text: inserted } of splices.reverse().sort((a, b) => b.from - a.from)) {
    result = Uint8Array.from([...result.subarray(0, from), ...encoder.encode(inserted), ...result.subarray(to)]);
  }

  const element = { comment: block.data.comment, commentStart, start, end: end + result.length - bytes.length };
  const draft = openElement(decoder.decode(result), element);
  return draft.build({ ...draft.fields, comment });
}
