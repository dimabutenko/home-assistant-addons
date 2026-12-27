// The LogQL selector of stage.match as conditions, and back. Only what Alloy accepts there is read: label matchers and
// the line filters `|=`, `!=`, `|~`, `!~` (ARCHITECTURE.md, "Selector builder"). Every condition keeps its source
// text until it is edited, so a selector that is not edited is written back unchanged.
// A line condition is a regex, which the block editor edits; `|=` and `!=` are read as the regex of their text.

import { parseRegex } from './regex.ts';

export type LabelOp = '=' | '!=' | '=~' | '!~';

export interface LabelCondition {
  name: string;
  op: LabelOp;
  value: string;
  /** The text before it, after the previous condition. */
  lead?: string;
  /** Its text; absent: it is new or edited. */
  source?: string;
}

export interface LineCondition {
  not: boolean;
  regex: string;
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

const BAD_LABEL = 'a label condition is not finished, or is not written as name="value"';

/** Why the parser stops at what follows a filter or the braces. */
function beyond(rest: string): string {
  if (/^or\b/.test(rest)) return 'it joins line filters with "or"';
  if (/^(\|=|!=|\|~|!~)\s*ip\s*\(/.test(rest)) return 'it filters by ip()';
  if (/^(\|>|!>)/.test(rest)) return 'it filters by a pattern, which stage.match does not accept';
  if (/^\|\s*[a-zA-Z_]/.test(rest)) return 'it has a label filter or another stage behind the braces';
  return 'what follows the braces is not a line filter, or is not finished';
}

/** The conditions, or why the text is not only label matchers and line filters. */
export function readSelector(text: string): Selector | { reason: string } {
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

  if (space() || !take(OPEN)) return { reason: 'it does not begin with {' };
  selector.open = space();
  let lead = '';
  while (!take(CLOSE)) {
    if (selector.labels.length) {
      const before = lead + (take(COMMA)?.[0] ?? '');
      if (!before.endsWith(',')) return { reason: BAD_LABEL };
      lead = before + space();
    }
    const match = take(MATCHER);
    const value = match ? unquote(match[3]) : undefined;
    if (!match || value === undefined) return { reason: BAD_LABEL };
    selector.labels.push({ name: match[1], op: match[2] as LabelOp, value, lead, source: match[0] });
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
    if (!match || value === undefined) return { reason: beyond(text.slice(match ? at - match[0].length : at)) };
    const op = match[1];
    const regex = op[1] === '~' ? value : quoteMeta(value);
    selector.lines.push({ regex, not: op.startsWith('!'), lead: before, source: match[0] });
  }
}

export function parseSelector(text: string): Selector | undefined {
  const read = readSelector(text);
  return 'reason' in read ? undefined : read;
}

/** undefined: the condition is not filled in yet. */
function labelText({ name, op, value, source }: LabelCondition): string | undefined {
  if (source !== undefined) return source;
  return name ? `${name}${op}${quote(value)}` : undefined;
}

/** The text of a regex that says nothing but a piece of text. */
function plainText(regex: string): string | undefined {
  const read = parseRegex(regex);
  if ('raw' in read || read.ignoreCase || read.variants.length !== 1 || read.variants[0].length !== 1) return undefined;
  const [block] = read.variants[0];
  return block.type === 'text' && !block.count ? block.text : undefined;
}

function lineText({ not, regex, source }: LineCondition): string | undefined {
  if (source !== undefined) return source;
  if (!regex) return undefined;
  const text = plainText(regex);
  if (text !== undefined) return `${not ? '!=' : '|='} ${quote(text)}`;
  return `${not ? '!~' : '|~'} ${quote(regex)}`;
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

/** A condition with a change; it is written anew. A change to what it already says leaves it as it is. */
export function edit<T extends LabelCondition | LineCondition>(condition: T, change: Partial<T>): T {
  const same = Object.entries(change).every(([key, value]) => condition[key as keyof T] === value);
  return same ? condition : { ...condition, ...change, source: undefined };
}

export const newLabel = (): LabelCondition => ({ name: '', op: '=', value: '' });
export const newLine = (): LineCondition => ({ not: false, regex: '' });
