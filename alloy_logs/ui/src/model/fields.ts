// The attributes a block can have. A field reads the text of an attribute into what a form shows and writes it back. A value that is
// not a literal (`sys.env(...)`, a reference) stays an expression: it is shown and written as it is.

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
  readonly emptyAllowed: boolean;

  constructor(name: string, options: FieldOptions) {
    this.name = name;
    this.hint = options.hint;
    this.default = options.default;
    this.required = !!options.required;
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

  protected code(text: string) {
    return `[${text.split(',').map((i) => i.trim()).filter(Boolean).map((i) => JSON.stringify(i)).join(', ')}]`;
  }
}

/** Exports of other components (`forward_to`, `targets`): always an expression. */
export class ReferenceField extends Field {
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

const PAIR = new RegExp(`(?:([A-Za-z_]\\w*)|(${STRING.source}))\\s*=\\s*(${STRING.source})`, 'g');
const OBJECT = new RegExp(`^\\{\\s*(?:(?:${PAIR.source})\\s*(?:,\\s*|(?=\\})))*\\}$`);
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

  protected code(text: string) {
    const pairs = entries(text).map((item) => {
      const [, key, value] = ENTRY.exec(item)!;
      return `${/^[A-Za-z_]\w*$/.test(key) ? key : JSON.stringify(key)} = ${JSON.stringify(value)}`;
    });
    return `{${pairs.join(', ')}}`;
  }

  override check(value: Value): string | undefined {
    const wrong = !value.expression && entries(value.text).some((item) => !ENTRY.exec(item)?.[1]);
    return wrong ? 'name=value, with commas between them.' : super.check(value);
  }
}

const entries = (text: string) => text.split(',').filter((item) => item.trim());
