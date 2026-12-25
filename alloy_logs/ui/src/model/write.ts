// Writes the changed fields and comment of a block into its file. Only the changed attributes are replaced, added or removed by
// their byte ranges; a form never regenerates a block, so everything else stays byte for byte.
import type { Block, Values } from './block.ts';
import { byteLength, openElement } from './edit.ts';
import { indentOf, indentUnit } from './lines.ts';
import { SettingsBlock, blankSettings } from './settings.ts';
import type { Child, Form } from './settings.ts';
import { ByteText, decode } from './splice.ts';
import type { Splice } from './splice.ts';

export interface Changes {
  comment: string;
  values: Values;
  /** The nested blocks by slot, as they are to be; a slot that is not named stays as it is. */
  children?: Form['children'];
}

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
  const file = new ByteText(source);
  const { bytes } = file;
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const step = unit ?? indentUnit(source.split('\n'));
  const { start, end, commentStart } = block.data;
  const splices: Splice[] = [];

  /** The text of a new nested block, written like a change of an empty one. */
  const render = (child: Child, indent: string) => {
    const fresh = blankSettings(child.block.name, child.block.slotType);
    const origin = fresh.data.raw.replace(/\n/g, eol);
    const data = { ...fresh.data, end: byteLength(origin), raw: origin };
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
          splices.push(file.cutStatement(arg));
          removed++;
        }
      } else if (arg) splices.push({ from: arg.start, to: arg.end, text: field.write(value, arg.raw) });
      else if (!field.isDefault(value)) added.push([field.name, field.write(value)]);
    }

    const outer = indentOf(file.text(file.lineStart(data.start), data.start));
    const last = attributes.at(-1);
    const first = last && file.text(file.lineStart(last.nameStart), last.nameStart);
    const inner = first !== undefined && !/\S/.test(first) ? first : outer + step;

    const blocks: Child[] = [];
    for (const [name, list] of Object.entries(nested)) {
      const saved = own.nested(name);
      for (const old of saved) {
        const child = list.find((c) => c.saved && c.key === old.start);
        if (child) collect(child.block, child.values, child.children);
        else {
          splices.push(file.cutBlock(old));
          removed++;
        }
      }
      blocks.push(...list.filter((c) => !c.saved));
    }
    if (!added.length && !blocks.length) return;

    // Attributes with aligned `=` stay aligned; a block without attributes gets them aligned, as `alloy fmt` writes them.
    const columns = new Set(attributes.map((a) => file.text(a.nameStart, a.start).indexOf('=')));
    const width = !attributes.length ? Math.max(0, ...added.map(([name]) => name.length))
      : columns.size === 1 ? [...columns][0] - 1 : 0;
    const lines = added.map(([name, code]) => `${inner}${name.padEnd(width)} = ${code}${eol}`).join('');
    // A blank line between a nested block and what is above it.
    const filled = data.args.length - removed + added.length > 0;
    const below = blocks.map((child, i) => `${filled || i ? eol : ''}${render(child, inner)}${eol}`).join('');

    const brace = data.end - 1;
    const anchor = file.lineEnd(last ? last.end : bytes.indexOf(123, data.start));
    if (anchor >= brace) {
      // A block on one line: its closing brace moves to a line of its own.
      splices.push({ from: brace, to: brace, text: eol + lines + below + outer });
      return;
    }
    if (lines) splices.push({ from: anchor + 1, to: anchor + 1, text: lines });
    if (below) splices.push({ from: file.lineStart(brace), to: file.lineStart(brace), text: below });
  };

  collect(block, values, children ?? {});

  const result = file.spliced(splices);

  const element = { comment: block.data.comment, commentStart, start, end: end + result.length - bytes.length };
  const draft = openElement(decode(result), element);
  return draft.build({ ...draft.fields, comment });
}
