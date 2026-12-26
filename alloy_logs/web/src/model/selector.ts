// The LogQL selector of stage.match as conditions, and back. Only what Alloy accepts there is read: label matchers and
// the line filters `|=`, `!=`, `|~`, `!~` (ARCHITECTURE.md, "Selector builder"). Every condition keeps its source
// text until it is edited, so a selector that is not edited is written back unchanged.

export type LabelOp = '=' | '!=' | '=~' | '!~' | 'in' | 'out';

export interface LabelCondition {
  name: string;
  op: LabelOp;
  /** One value, or the pieces of regex of `in` and `out`. */
  values: string[];
  /** The text before it, after the previous condition. */
  lead?: string;
  /** Its text; absent: it is new or edited. */
  source?: string;
}

export type LineForm = 'contains' | 'words' | 'regex' | 'starts';

export interface LineCondition {
  form: LineForm;
  not: boolean;
  /** Plain text for `contains`; a regex for `regex`; pieces of regex for `words` and `starts`. */
  values: string[];
  ignoreCase: boolean;
  wholeWords: boolean;
  lead?: string;
  source?: string;
}

export interface Selector {
  labels: LabelCondition[];
  lines: LineCondition[];
  /** White space inside the braces, and behind the last filter. */
  open: string;
  close: string;
  tail: string;
  /** true: read from an empty text, which stays empty while there is no condition to write. */
  blank: boolean;
}

const META = /[\\.+*?()|[\]{}^$]/g;
export const quoteMeta = (text: string) => text.replace(META, '\\$&');

/** The parts of a regex at its `|` of the top level; undefined: its groups or classes do not close. */
export function alternatives(regex: string): string[] | undefined {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < regex.length; i++) {
    const c = regex[i];
    if (c === '\\') {
      // \Q quotes everything up to \E.
      if (regex[i + 1] === 'Q' || i + 1 === regex.length) return undefined;
      i++;
    } else if (c === '[') {
      let j = i + 1;
      if (regex[j] === '^') j++;
      if (regex[j] === ']') j++;
      for (; j < regex.length && regex[j] !== ']'; j++) {
        if (regex[j] === '\\') j++;
        else if (regex.startsWith('[:', j)) {
          const end = regex.indexOf(':]', j + 2);
          if (end >= 0) j = end + 1;
        }
      }
      if (j >= regex.length) return undefined;
      i = j;
    } else if (c === '(') depth++;
    else if (c === ')') {
      if (!depth--) return undefined;
    } else if (c === '|' && !depth) {
      parts.push(regex.slice(from, i));
      from = i + 1;
    }
  }
  if (depth) return undefined;
  parts.push(regex.slice(from));
  return parts;
}

const full = (parts: string[] | undefined): parts is string[] => !!parts && parts.every(Boolean);
/** Flags for what follows, such as `(?i)`, would not stay inside one variant. */
const flags = (piece: string) => /^\(\?[imsU-]+\)/.test(piece);

/** The regex of a line condition; `contains` with its case is not a regex. */
export function regexOf({ form, values, ignoreCase, wholeWords }: LineCondition): string {
  const items = values.filter(Boolean);
  const insensitive = ignoreCase ? '(?i)' : '';
  if (form === 'contains') return insensitive + quoteMeta(values[0] ?? '');
  if (form === 'words') {
    const bound = wholeWords ? '\\b' : '';
    return `${insensitive}${bound}(${items.join('|')})${bound}`;
  }
  if (form === 'starts') {
    const one = items.length === 1 && alternatives(items[0])?.length === 1;
    return one ? `^${items[0]}` : `^(${items.join('|')})`;
  }
  return values[0] ?? '';
}

/** The form of a regex: one is offered only when writing it gives the same regex. */
function readRegex(regex: string): Pick<LineCondition, 'form' | 'values' | 'ignoreCase' | 'wholeWords'> {
  const plain = { ignoreCase: false, wholeWords: false };

  if (regex.startsWith('^')) {
    const rest = regex.slice(1);
    const group = rest.startsWith('(') && !rest.startsWith('(?') && rest.endsWith(')') ? alternatives(rest.slice(1, -1)) : undefined;
    if (group && group.length > 1) {
      if (full(group) && !group.some(flags)) return { ...plain, form: 'starts', values: group };
    } else if (rest && !flags(rest) && alternatives(rest)?.length === 1 && !group) {
      return { ...plain, form: 'starts', values: [rest] };
    }
  }

  const words = /^(\(\?i\))?(\\b)?\(([^]*)\)(\\b)?$/.exec(regex);
  if (words) {
    const [, insensitive, left, inner, right] = words;
    const parts = alternatives(inner);
    if ((insensitive || left) && !left === !right && !inner.startsWith('?') && full(parts)) {
      return { form: 'words', values: parts, ignoreCase: !!insensitive, wholeWords: !!left };
    }
  }

  if (regex.startsWith('(?i)')) {
    const rest = regex.slice(4);
    const text = rest.replace(/\\([\\.+*?()|[\]{}^$])/g, '$1');
    if (text && quoteMeta(text) === rest) return { form: 'contains', values: [text], ignoreCase: true, wholeWords: false };
  }

  return { ...plain, form: 'regex', values: [regex] };
}

const ESCAPES: Record<string, string> = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', '"': '"' };

/** The value of a LogQL string, which is a Go string literal; undefined: it is not one that the builder reads. */
function unquote(literal: string): string | undefined {
  const body = literal.slice(1, -1);
  if (literal.startsWith('`')) return body;
  let bad = false;
  const value = body.replace(/\\(x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8}|[0-7]{3}|[^]?)/g, (_, escape: string) => {
    if (escape.length === 1 && Object.hasOwn(ESCAPES, escape)) return ESCAPES[escape];
    const code = /^[xuU]./.test(escape) ? parseInt(escape.slice(1), 16) : /^[0-7]{3}$/.test(escape) ? parseInt(escape, 8) : NaN;
    // Above 127, \x and the octal form are single bytes of UTF-8, not characters.
    const byte = !/^[uU]/.test(escape) && code > 127;
    if (Number.isNaN(code) || byte || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
      bad = true;
      return '';
    }
    return String.fromCodePoint(code);
  });
  return bad ? undefined : value;
}

// A backtick is escaped, so that a selector in a raw string of Alloy can stay one.
const quote = (value: string) => JSON.stringify(value).replaceAll('`', '\\x60');

const STRING = /"(?:\\.|[^"\\\n])*"|`[^`]*`/.source;
const SPACE = /\s*/y;
const OPEN = /\{/y;
const CLOSE = /\}/y;
const COMMA = /,/y;
const MATCHER = new RegExp(`([a-zA-Z_]\\w*)\\s*(=~|!~|!=|=)\\s*(${STRING})`, 'y');
const FILTER = new RegExp(`(\\|=|\\|~|!=|!~)\\s*(${STRING})`, 'y');

/** undefined: the selector has something else than label matchers and line filters, or is not finished. */
export function parseSelector(text: string): Selector | undefined {
  const selector: Selector = { labels: [], lines: [], open: '', close: '', tail: '', blank: !text.trim() };
  if (selector.blank) return selector;
  let at = 0;
  const take = (pattern: RegExp) => {
    pattern.lastIndex = at;
    const match = pattern.exec(text);
    if (match) at = pattern.lastIndex;
    return match;
  };
  const space = () => take(SPACE)![0];

  if (space() || !take(OPEN)) return undefined;
  selector.open = space();
  let lead = '';
  while (!take(CLOSE)) {
    if (selector.labels.length) {
      const before = lead + (take(COMMA)?.[0] ?? '');
      if (!before.endsWith(',')) return undefined;
      lead = before + space();
    }
    const match = take(MATCHER);
    const value = match ? unquote(match[3]) : undefined;
    if (!match || value === undefined) return undefined;
    const written = match[2] as LabelOp;
    const parts = written === '=~' || written === '!~' ? alternatives(value) : undefined;
    const list = full(parts) && parts.length > 1;
    selector.labels.push({
      name: match[1], op: list ? (written === '=~' ? 'in' : 'out') : written, values: list ? parts : [value],
      lead, source: match[0],
    });
    lead = space();
  }
  selector.close = lead;

  for (;;) {
    const before = space();
    if (at === text.length) {
      selector.tail = before;
      return selector;
    }
    const match = take(FILTER);
    const value = match ? unquote(match[2]) : undefined;
    if (!match || value === undefined) return undefined;
    const op = match[1];
    const read = op[1] === '~' ? readRegex(value)
      : { form: 'contains' as const, values: [value], ignoreCase: false, wholeWords: false };
    selector.lines.push({ ...read, not: op.startsWith('!'), lead: before, source: match[0] });
  }
}

/** undefined: the condition is not filled in yet. */
function labelText({ name, op, values, source }: LabelCondition): string | undefined {
  if (source !== undefined) return source;
  if (!name) return undefined;
  if (op === 'in' || op === 'out') {
    const items = values.filter(Boolean);
    return items.length ? `${name}${op === 'in' ? '=~' : '!~'}${quote(items.join('|'))}` : undefined;
  }
  return `${name}${op}${quote(values[0] ?? '')}`;
}

function lineText(condition: LineCondition): string | undefined {
  const { form, not, values, ignoreCase, source } = condition;
  if (source !== undefined) return source;
  if (!values.some(Boolean)) return undefined;
  if (form === 'contains' && !ignoreCase) return `${not ? '!=' : '|='} ${quote(values[0])}`;
  return `${not ? '!~' : '|~'} ${quote(regexOf(condition))}`;
}

export function writeSelector({ labels, lines, open, close, tail, blank }: Selector): string {
  const written = <T extends { lead?: string }>(list: T[], text: (item: T) => string | undefined) =>
    list.flatMap((item) => {
      const code = text(item);
      return code === undefined ? [] : [{ lead: item.lead, code }];
    });
  const matchers = written(labels, labelText);
  const filters = written(lines, lineText);
  if (blank && !matchers.length && !filters.length) return '';
  const inside = matchers.map(({ lead, code }, i) => (i ? lead || ', ' : '') + code).join('');
  return `{${open}${inside}${close}}${filters.map(({ lead, code }) => (lead ?? ' ') + code).join('')}${tail}`;
}

/** A label condition with another operator or value; it is written anew. */
export function editLabel(condition: LabelCondition, change: Partial<LabelCondition>): LabelCondition {
  const next = { ...condition, ...change, source: undefined };
  const list = (op: LabelOp) => op === 'in' || op === 'out';
  if (change.op && list(change.op) !== list(condition.op)) {
    next.values = list(change.op)
      ? (alternatives(condition.values[0] ?? '') ?? condition.values).filter(Boolean)
      : [condition.values.join('|')];
  }
  return next;
}

/** A line condition with another form or value; what was typed is carried over to the new form. */
export function editLine(condition: LineCondition, change: Partial<LineCondition>): LineCondition {
  const next = { ...condition, ...change, source: undefined };
  const { form } = change;
  if (!form || form === condition.form) return next;
  const filled = condition.values.some(Boolean);
  const list = condition.form === 'words' || condition.form === 'starts';
  if (form === 'regex') return { ...next, values: [filled ? regexOf(condition) : ''], ignoreCase: false };
  if (form === 'contains') return { ...next, values: [condition.values.filter(Boolean).join('|')] };
  const values = list ? condition.values : condition.values.flatMap((v) => alternatives(v) ?? [v]).filter(Boolean);
  // A list of words is whole words without case until the user says otherwise.
  return form === 'words' ? { ...next, values, wholeWords: true, ignoreCase: true } : { ...next, values };
}

export const newLabel = (): LabelCondition => ({ name: '', op: '=', values: [''] });
export const newLine = (): LineCondition => ({ form: 'contains', not: false, values: [''], ignoreCase: false, wholeWords: false });
