// The attributes a block can have. A field reads the text of an attribute into what a form shows and writes it back. A value that is
// not a literal (`sys.env(...)`, a reference) stays an expression: it is shown and written as it is.

import { parseSelector } from './selector.ts';

export interface Value {
  text: string;
  expression: boolean;
}

export interface FieldOptions {
  /** What the field does and what its default means. */
  hint: string;
  /** What Alloy assumes without the attribute, as the field shows it. */
  default?: string;
  required?: boolean;
  /** What the form calls it; absent: its name. */
  label?: string;
  /** An empty string means something else than no attribute. */
  emptyAllowed?: boolean;
}

/** The value of a string literal in quotes or backticks; undefined for anything else. */
export function stringLiteral(raw: string): string | undefined {
  if (/^`[^`]*`$/.test(raw)) return raw.slice(1, -1);
  if (!raw.startsWith('"')) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'string' ? value : undefined;
  } catch {
    // an Alloy escape that JSON does not know
    return undefined;
  }
}

export abstract class Field {
  readonly name: string;
  readonly hint: string;
  readonly default?: string;
  readonly required: boolean;
  readonly label?: string;
  readonly emptyAllowed: boolean;

  constructor(name: string, options: FieldOptions) {
    this.name = name;
    this.hint = options.hint;
    this.default = options.default;
    this.required = !!options.required;
    this.label = options.label;
    this.emptyAllowed = !!options.emptyAllowed;
  }

  read(raw: string): Value {
    const text = this.literal(raw);
    return text === undefined ? { text: raw, expression: true } : { text, expression: false };
  }

  /** The Alloy text of a value; `previous` is the text it replaces. */
  write(value: Value, previous?: string): string {
    return value.expression ? value.text.trim() : this.code(value.text, previous);
  }

  isDefault(value: Value): boolean {
    return !value.expression && value.text === this.default;
  }

  /** Why the value cannot be written; undefined if it can. */
  check(value: Value): string | undefined {
    return value.expression && !value.text.trim() ? 'The expression is empty.' : undefined;
  }

  /** The values to choose from, each with what it means; undefined: the value is typed. */
  get choices(): Readonly<Record<string, string>> | undefined {
    return undefined;
  }

  /** What a choice list offers for this value: also no choice, without a default, and a value from a file that is not one. */
  options(value: Value | undefined): Readonly<Record<string, string>> | undefined {
    const known = this.choices;
    if (!known || value?.expression) return undefined;
    const none: Record<string, string> = this.default === undefined ? { '': '' } : {};
    const other: Record<string, string> = value && !(value.text in known) ? { [value.text]: '' } : {};
    return { ...none, ...known, ...other };
  }

  /** true: typed on several lines. */
  get multiline(): boolean {
    return false;
  }

  /** undefined: `raw` is not a literal of this field. */
  protected abstract literal(raw: string): string | undefined;

  protected abstract code(text: string, previous?: string): string;
}

export class StringField extends Field {
  protected literal(raw: string) {
    return stringLiteral(raw);
  }

  protected code(text: string, previous?: string) {
    // A raw string stays raw: a regular expression keeps its single backslashes.
    return previous?.startsWith('`') && !text.includes('`') ? `\`${text}\`` : JSON.stringify(text);
  }
}

/** What a regex of a field does, which decides what the block editor shows for it. */
export type RegexUse =
  /** Picks lines, or a value named by `source`. */
  | 'line'
  /** `regex` of a relabel rule: the whole value of a label. */
  | 'rule'
  /** The groups are replaced (stage.replace). */
  | 'replace'
  /** The named groups become extracted values (stage.regex). */
  | 'extract'
  /** Picks the lines that start an entry (stage.multiline). */
  | 'firstline'
  /** Picks names of keys or values. */
  | 'keys'
  /** Picks pieces of text that are left alone (stage.luhn). */
  | 'skip';

/** A regex that the block editor opens. */
export class RegexField extends StringField {
  readonly use: RegexUse;

  constructor(name: string, options: FieldOptions & { use?: RegexUse }) {
    super(name, options);
    this.use = options.use ?? 'line';
  }
}

/** The LogQL selector of stage.match; the block editor shows it as conditions. */
export class SelectorField extends StringField {
  override check(value: Value): string | undefined {
    const selector = value.expression ? undefined : parseSelector(value.text);
    return selector && !selector.labels.length ? 'Alloy needs at least one label condition.' : super.check(value);
  }
}

export class EnumField extends StringField {
  private readonly meanings: Readonly<Record<string, string>>;

  constructor(name: string, meanings: Readonly<Record<string, string>>, options: FieldOptions) {
    super(name, options);
    this.meanings = meanings;
  }

  override get choices() {
    return this.meanings;
  }
}

export class BoolField extends Field {
  override get choices() {
    return { true: '', false: '' };
  }

  protected literal(raw: string) {
    return /^(true|false)$/.test(raw) ? raw : undefined;
  }

  protected code(text: string) {
    return text;
  }
}

export class NumberField extends Field {
  protected literal(raw: string) {
    return /^\d+$/.test(raw) ? raw : undefined;
  }

  protected code(text: string) {
    return text.trim();
  }

  override check(value: Value): string | undefined {
    return !value.expression && !/^\d+$/.test(value.text.trim()) ? 'A whole number.' : super.check(value);
  }
}

/** A number with an optional fraction, from 0 to `max`. */
export class DecimalField extends NumberField {
  private readonly max: number;

  constructor(name: string, options: FieldOptions, max = Infinity) {
    super(name, options);
    this.max = max;
  }

  protected override literal(raw: string) {
    return /^\d+(\.\d+)?$/.test(raw) ? raw : undefined;
  }

  override check(value: Value): string | undefined {
    if (value.expression) return value.text.trim() ? undefined : 'The expression is empty.';
    const text = value.text.trim();
    if (/^\d+(\.\d+)?$/.test(text) && Number(text) <= this.max) return undefined;
    return this.max === Infinity ? 'A number, such as 5 or 0.5.' : `A number from 0 to ${this.max}.`;
  }
}

const STRING = /"(?:\\.|[^"\\\n])*"|`[^`]*`/g;
const STRING_LIST = new RegExp(`^\\[\\s*(?:(?:${STRING.source})\\s*(?:,\\s*|(?=\\])))*\\]$`);

/** A list of strings, shown with commas between them. */
export class ListField extends Field {
  protected literal(raw: string) {
    if (!STRING_LIST.test(raw)) return undefined;
    const items = [...raw.matchAll(STRING)].map((m) => stringLiteral(m[0]));
    // A comma inside an item could not be told from a separator.
    return items.some((i) => i === undefined || i.includes(',') || i !== i.trim()) ? undefined : items.join(', ');
  }

  protected code(text: string, previous?: string) {
    return arrayOf(text.split(',').map((i) => i.trim()).filter(Boolean).map((i) => JSON.stringify(i)), previous);
  }
}

const NUMBERS = /^\[\s*(?:\d+(?:\.\d+)?\s*(?:,\s*|(?=\])))*\]$/;
const items = (text: string) => text.split(',').map((i) => i.trim()).filter(Boolean);

/** A list of numbers, shown with commas between them. */
export class NumberListField extends Field {
  protected literal(raw: string) {
    return NUMBERS.test(raw) ? items(raw.slice(1, -1)).join(', ') : undefined;
  }

  protected code(text: string, previous?: string) {
    return arrayOf(items(text), previous);
  }

  override check(value: Value): string | undefined {
    if (value.expression) return super.check(value);
    return items(value.text).every((i) => /^\d+(\.\d+)?$/.test(i)) ? undefined : 'Numbers with commas between them, such as 0.1, 1, 10.';
  }
}

/** What goes along a connection between components. */
export type Signal = 'logs' | 'metrics' | 'targets' | 'rules';

const REFERENCE = /[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+/g;
const ONE = new RegExp(`^(?:${REFERENCE.source})$`);
const LIST = new RegExp(`^\\[\\s*(?:(?:${REFERENCE.source})\\s*(?:,\\s*|(?=\\])))*\\]$`);

/** Exports of other components (`<component id>.<export>`): always an expression. */
export abstract class ReferenceField extends Field {
  readonly signal: Signal;
  /** true: it names the blocks that receive from this one; false: the ones that this one takes from. */
  abstract readonly push: boolean;
  /** The expression that can be read as references, for messages. */
  abstract readonly shape: string;

  constructor(name: string, signal: Signal, options: FieldOptions) {
    super(name, options);
    this.signal = signal;
  }

  /** The references of an expression; undefined: it is not in the shape of the field and stays text. */
  abstract refs(raw: string): string[] | undefined;

  /** The references with `ref` connected. */
  abstract plug(refs: readonly string[], ref: string): string[];

  /** The value that names `refs`; undefined: no attribute. `previous` is the expression it replaces. */
  valueOf(refs: readonly string[], previous?: string): Value | undefined {
    const old = previous === undefined ? undefined : this.refs(previous);
    const same = old?.length === refs.length && old.every((ref, i) => ref === refs[i]);
    const text = same ? previous : this.format(refs, previous);
    return text === undefined ? undefined : { text, expression: true };
  }

  protected abstract format(refs: readonly string[], previous?: string): string | undefined;

  override read(raw: string): Value {
    return { text: raw, expression: true };
  }

  protected literal() {
    return undefined;
  }

  protected code(text: string) {
    return text.trim();
  }
}

/** A list of receivers (`forward_to`). */
export class ForwardField extends ReferenceField {
  readonly push = true;
  readonly shape = 'a list of references';

  refs(raw: string) {
    return LIST.test(raw) ? raw.match(REFERENCE) ?? [] : undefined;
  }

  plug(refs: readonly string[], ref: string) {
    return [...refs, ref];
  }

  protected format(refs: readonly string[], previous = '') {
    return arrayOf(refs, this.refs(previous)?.length ? previous : '');
  }
}

/** An array of these items; `previous` is the array it replaces: one with an item per line stays so. */
function arrayOf(items: readonly string[], previous = ''): string {
  const indent = /\n([ \t]*)\S/.exec(previous)?.[1];
  if (indent === undefined || !items.length) return `[${items.join(', ')}]`;
  const eol = previous.includes('\r\n') ? '\r\n' : '\n';
  const close = /\n([ \t]*)\]$/.exec(previous)?.[1] ?? '';
  return `[${items.map((item) => `${eol}${indent}${item},`).join('')}${eol}${close}]`;
}

/** One export that the block takes (`relabel_rules`, `targets`). */
export class TakeField extends ReferenceField {
  readonly push = false;
  readonly shape = 'a reference to one component';

  refs(raw: string) {
    if (ONE.test(raw)) return [raw];
    return /^\[\s*\]$/.test(raw) ? [] : undefined;
  }

  plug(_refs: readonly string[], ref: string) {
    return [ref];
  }

  protected format(refs: readonly string[]) {
    // A required attribute takes the empty list, any other one goes.
    return refs[0] ?? (this.required ? '[]' : undefined);
  }
}

const PAIR = new RegExp(`(?:([A-Za-z_]\\w*)|(${STRING.source}))\\s*=\\s*(${STRING.source})`, 'g');
const OBJECT_TEXT = `\\{\\s*(?:(?:${PAIR.source})\\s*(?:,\\s*|(?=\\})))*\\}`;
const OBJECT = new RegExp(`^${OBJECT_TEXT}$`);
const OBJECTS = new RegExp(OBJECT_TEXT, 'g');
const OBJECT_LIST = new RegExp(`^\\[\\s*(?:${OBJECT_TEXT}\\s*(?:,\\s*|(?=\\])))*\\]$`);
const ENTRY = /^\s*([^=,]*?)\s*=\s*(.*?)\s*$/;

/** A map of strings, shown as `name=value` with commas between them. */
export class MapField extends Field {
  protected literal(raw: string) {
    if (!OBJECT.test(raw)) return undefined;
    const pairs = [...raw.matchAll(PAIR)].map((m) => [m[1] ?? stringLiteral(m[2]), stringLiteral(m[3])]);
    // What could not be told from a separator stays an expression.
    const plain = (text: string | undefined, separators: RegExp) => text !== undefined && !separators.test(text) && text === text.trim();
    return pairs.every(([key, value]) => plain(key, /[,=]/) && plain(value, /,/))
      ? pairs.map(([key, value]) => `${key}=${value}`).join(', ')
      : undefined;
  }

  protected code(text: string, previous?: string) {
    const pairs = mapRows(text).map(([key, value]) =>
      [/^[A-Za-z_]\w*$/.test(key) ? key : JSON.stringify(key), JSON.stringify(value)]);
    return objectOf(pairs, previous);
  }

  override check(value: Value): string | undefined {
    const wrong = !value.expression && entries(value.text).some((item) => !ENTRY.exec(item)?.[1]);
    return wrong ? 'name=value, with commas between them.' : super.check(value);
  }
}

const entries = (text: string) => text.split(',').filter((item) => item.trim());

/** The names and values of the text of a map; an item without `=` is a name alone. */
export const mapRows = (text: string): [string, string][] => entries(text).map((item) => {
  const [, key, value] = ENTRY.exec(item) ?? [item, item.trim(), ''];
  return [key, value];
});

/** An object of these pairs; `previous` is the one it replaces: one with a pair per line stays so, `=` aligned. */
function objectOf(pairs: string[][], previous = ''): string {
  const indent = /\n([ \t]*)\S/.exec(previous)?.[1];
  if (indent === undefined || !pairs.length) return `{${pairs.map(([key, value]) => `${key} = ${value}`).join(', ')}}`;
  const eol = previous.includes('\r\n') ? '\r\n' : '\n';
  const close = /\n([ \t]*)\}$/.exec(previous)?.[1] ?? '';
  const width = Math.max(...pairs.map(([key]) => key.length));
  return `{${pairs.map(([key, value]) => `${eol}${indent}${key.padEnd(width)} = ${value},`).join('')}${eol}${close}}`;
}

const PATHS = new MapField('target', { hint: '' });
const lines = (text: string) => text.split('\n').filter((line) => line.trim());

/** A list of targets given by hand (`path_targets`): one per line, each as `name=value` pairs. */
export class TargetsField extends Field {
  /** The name every target has to set. */
  private readonly key: string;

  constructor(name: string, key: string, options: FieldOptions) {
    super(name, options);
    this.key = key;
  }

  override get multiline() {
    return true;
  }

  protected literal(raw: string) {
    if (!OBJECT_LIST.test(raw)) return undefined;
    const targets = [...raw.matchAll(OBJECTS)].map((m) => PATHS.read(m[0]));
    return targets.some((t) => t.expression || !t.text) ? undefined : targets.map((t) => t.text).join('\n');
  }

  protected code(text: string, previous?: string) {
    return arrayOf(lines(text).map((line) => PATHS.write({ text: line, expression: false })), previous);
  }

  override check(value: Value): string | undefined {
    if (value.expression) return super.check(value);
    const named = new RegExp(`(^|,)\\s*${this.key}\\s*=`);
    const wrong = lines(value.text).some((line) => PATHS.check({ text: line, expression: false }) || !named.test(line));
    return wrong ? `One target per line, as name=value with commas between them; each needs ${this.key}.` : undefined;
  }
}

// The short forms that declarations use.
export const flag = (name: string, hint: string, value = 'false') => new BoolField(name, { default: value, hint });
export const text = (name: string, hint: string, value?: string) => new StringField(name, { default: value, hint });
export const number = (name: string, hint: string, value?: string) => new NumberField(name, { default: value, hint });
export const map = (name: string, hint: string) => new MapField(name, { hint });
export const needed = (name: string, hint: string) => new StringField(name, { required: true, hint });
