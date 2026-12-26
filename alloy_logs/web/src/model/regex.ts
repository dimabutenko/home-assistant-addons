// A regex (RE2, as Go reads it) as a chain of blocks, and back (ARCHITECTURE.md, "Block editor"). Every block keeps its
// source text until it is edited, so an expression that is not edited is written back unchanged. A group has no source
// of its own: its blocks have theirs, so an edit inside it rewrites only the edited block. What the blocks cannot say
// keeps the whole expression as raw text.
import { quoteMeta } from './selector.ts';

/** `chars` and `except` carry `chars`, the inside of the brackets as a regex writes it. */
export type RunSet = 'digits' | 'non-space' | 'space' | 'word' | 'chars' | 'except';

/** `count` is the repetition as a regex writes it: '', '?', '+', '*', '{n}', '{n,}', '{n,m}', each also with '?'. */
export type Block = { source?: string } & (
  | { type: 'text'; text: string; count: string }
  | { type: 'run'; set: RunSet; chars?: string; count: string }
  | { type: 'any'; count: string }
  | { type: 'start' }
  | { type: 'end' }
  | { type: 'boundary' }
  | { type: 'words'; words: string[]; capture: Capture; count: string }
  /** One variant: a piece that is optional, repeated or captured. More: one of them. */
  | { type: 'group'; variants: Block[][]; capture: Capture; count: string; angle?: boolean }
  | { type: 'not-start'; chars: string }
  | { type: 'exception'; words: string[] }
  | { type: 'date'; date: boolean; fraction: '' | '{3}' | '+' }
);

/** null: not captured; '': captured without a name. */
export type Capture = string | null;

export interface BlockRegex {
  ignoreCase: boolean;
  /** The alternatives of the whole expression; mostly one. */
  variants: Block[][];
}
export interface RawRegex {
  raw: string;
  reason: string;
}
export type Regex = BlockRegex | RawRegex;

/** Levels of "one of" inside each other that are still shown as blocks. */
const MAX_LEVELS = 2;

class Unreadable extends Error {}
const fail = (reason: string): never => {
  throw new Unreadable(reason);
};

const CLASSES: Record<string, { set: RunSet; chars?: string }> = {
  d: { set: 'digits' }, S: { set: 'non-space' }, s: { set: 'space' }, w: { set: 'word' },
  D: { set: 'except', chars: '\\d' }, W: { set: 'except', chars: '\\w' },
};
const CONTROLS: Record<string, string> = { a: '\x07', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' };
const POSIX = /^\[:\^?(?:alnum|alpha|ascii|blank|cntrl|digit|graph|lower|print|punct|space|upper|word|xdigit):\]/;
const QUANTIFIER = /(?:[*+?]|\{(0|[1-9]\d*)(,(0|[1-9]\d*)?)?\})\??/y;
const UNICODE_CLASS = /\\[pP](?:([A-Za-z])|\{\^?(\w+)\})/y;

/** A general category or a script of Unicode. */
function unicodeName(name: string): boolean {
  if (name === 'Any') return true;
  return ['gc', 'Script'].some((property) => {
    try {
      return !!new RegExp(`\\p{${property}=${name}}`, 'u');
    } catch {
      return false;
    }
  });
}

const at = (pattern: RegExp, text: string, index: number) => {
  pattern.lastIndex = index;
  return pattern.exec(text);
};

type Escape = { length: number } & ({ char: string } | { class: string });

/** The escape at `i`, which is a backslash: one character, or a class such as `\d` or `\pL`. */
function escapeAt(text: string, i: number): Escape {
  const e = text[i + 1] ?? fail('a \\ at the end');
  if (e in CLASSES) return { length: 2, class: e };
  if (e === 'p' || e === 'P') {
    const match = at(UNICODE_CLASS, text, i) ?? fail('a Unicode class that is not finished');
    if (!unicodeName(match[1] ?? match[2])) fail('an unknown Unicode class');
    return { length: match[0].length, class: e };
  }
  if (e in CONTROLS) return { length: 2, char: CONTROLS[e] };
  const number = /^\\(?:x([\da-fA-F]{2})|x\{([\da-fA-F]+)\}|(0[0-7]{0,2}|[1-7][0-7]{1,2}))/.exec(text.slice(i, i + 12));
  if (number) {
    const code = number[3] ? parseInt(number[3], 8) : parseInt(number[1] ?? number[2], 16);
    if (code > 0x10ffff) fail('a character code that is too big');
    return { length: number[0].length, char: String.fromCodePoint(code) };
  }
  // ASCII punctuation and white space stand for themselves.
  if (/[^\dA-Za-z\u0080-\uffff]/.test(e)) return { length: 2, char: e };
  return fail(`\\${e} is not supported`);
}

/** The length of the class at `i`, which is a `[`. */
function classAt(text: string, i: number): number {
  let j = text[i + 1] === '^' ? i + 2 : i + 1;
  const item = (): number | undefined => {
    if (text[j] === '\\') {
      const escape = escapeAt(text, j);
      j += escape.length;
      return 'char' in escape ? escape.char.codePointAt(0) : undefined;
    }
    const code = text.codePointAt(j) ?? fail('[ is not closed');
    j += code > 0xffff ? 2 : 1;
    return code;
  };
  // A `]` that comes first is a character.
  for (let first = true; first || text[j] !== ']'; first = false) {
    if (text.startsWith('[:', j) && text.indexOf(':]', j + 2) >= 0) {
      const named = POSIX.exec(text.slice(j)) ?? fail('an unknown [:class:]');
      j += named[0].length;
      continue;
    }
    const low = item();
    if (low !== undefined && text[j] === '-' && j + 1 < text.length && text[j + 1] !== ']') {
      j++;
      const high = item();
      if (high === undefined || high < low) fail('a range of characters that is not valid');
    }
  }
  return j + 1 - i;
}

/** The blocks of a regex, one per character, class or group; `tidy` joins them. */
function read(regex: string, from: number): Block[][] {
  let i = from;

  const alternation = (): Block[][] => {
    const variants = [sequence()];
    while (regex[i] === '|') {
      i++;
      variants.push(sequence());
    }
    return variants;
  };

  const sequence = (): Block[] => {
    const blocks: Block[] = [];
    while (i < regex.length && regex[i] !== '|' && regex[i] !== ')') blocks.push(...piece());
    return tidy(blocks);
  };

  /** The repetition at `i`, or ''. */
  const repetition = (): string => {
    const match = at(QUANTIFIER, regex, i);
    if (!match) return '';
    const [count, min, comma, max] = match;
    if (Number(min ?? 0) > 1000 || Number(max ?? 0) > 1000) fail('more than 1000 repetitions');
    if (comma && max !== undefined && Number(max) < Number(min)) fail('a repetition with its bounds swapped');
    i += count.length;
    if (at(QUANTIFIER, regex, i)) fail('a repetition of a repetition');
    return count;
  };

  const group = (): Block => {
    const start = i;
    const open = /^\((?:\?:|\?P?<\w+>)?/.exec(regex.slice(i))![0];
    if (open === '(' && regex[i + 1] === '?') fail('this group form has no block');
    i += open.length;
    const name = open.endsWith('>') ? open.slice(open.indexOf('<') + 1, -1) : '';
    const capture = open === '(?:' ? null : name;
    const variants = alternation();
    if (regex[i] !== ')') fail('( is not closed');
    i++;
    const count = repetition();
    const words = variants.map(([first, ...rest]) => (first?.type === 'text' && !first.count && !rest.length ? first.text : undefined));
    if (words.length > 1 && words.every((w) => w !== undefined)) {
      return { type: 'words', words, capture, count, source: regex.slice(start, i) };
    }
    return { type: 'group', variants, capture, count, ...(open.startsWith('(?<') ? { angle: true } : {}) };
  };

  const piece = (): Block[] => {
    const start = i;
    const c = regex[i];
    const source = () => regex.slice(start, i);
    const anchor = (type: 'start' | 'end' | 'boundary', length: number): Block[] => {
      i += length;
      if (repetition()) fail('a repeated anchor or word boundary');
      return [{ type, source: source() }];
    };
    const counted = (block: Block, length: number): Block[] => {
      i += length;
      const count = repetition();
      return [{ ...block, count, source: source() } as Block];
    };
    const text = (value: string, length: number) => counted({ type: 'text', text: value, count: '' }, length);

    if (c === '^') return anchor('start', 1);
    if (c === '$') return anchor('end', 1);
    if (c === '.') return counted({ type: 'any', count: '' }, 1);
    if (c === '(') return [group()];
    if (c === '[') {
      const length = classAt(regex, i);
      const except = regex[i + 1] === '^';
      const chars = regex.slice(i + (except ? 2 : 1), i + length - 1);
      return counted({ type: 'run', set: except ? 'except' : 'chars', chars, count: '' }, length);
    }
    if (c === '\\') {
      const e = regex[i + 1];
      if (e === 'b') return anchor('boundary', 2);
      if (e === 'A') return anchor('start', 2);
      if (e === 'z') return anchor('end', 2);
      if (e === 'Q') {
        // Everything up to \E is text; a repetition behind it takes the last character only.
        const end = regex.indexOf('\\E', i + 2);
        const quoted = [...regex.slice(i + 2, end < 0 ? regex.length : end)];
        i = end < 0 ? regex.length : end + 2;
        if (!quoted.length || at(QUANTIFIER, regex, i)) fail('\\Q in a form that has no block');
        return [{ type: 'text', text: quoted.join(''), count: '', source: source() }];
      }
      const escape = escapeAt(regex, i);
      if ('char' in escape) return text(escape.char, escape.length);
      const run = CLASSES[escape.class] ?? { set: 'chars' as const, chars: regex.slice(i, i + escape.length) };
      return counted({ type: 'run', ...run, count: '' }, escape.length);
    }
    if (at(QUANTIFIER, regex, i)) fail(`nothing to repeat before ${c}`);
    const value = String.fromCodePoint(regex.codePointAt(i)!);
    return text(value, value.length);
  };

  const variants = alternation();
  if (i < regex.length) fail('an extra )');
  return variants;
}

// ---- presets and joining ----

const DATE = /^(\\d\{4\}-\\d\\d-\\d\\d )?\\d\\d:\\d\\d:\\d\\d(?:\\\.\\d(\{3\}|\+))?/;
const isDigit = (block: Block | undefined) => block?.type === 'run' && block.set === 'digits';

/** A preset that starts at `from`, and the number of blocks it takes. */
function preset(blocks: Block[], from: number): [Block, number] | undefined {
  const [first, second, third, fourth] = blocks.slice(from, from + 4);
  const joined = (length: number) => blocks.slice(from, from + length).map((b) => b.source).join('');

  if (first.type === 'start' && first.source === '^' && second?.type === 'run' && second.set === 'except'
    && second.source?.startsWith('[^') && !second.count) {
    return [{ type: 'not-start', chars: second.chars!, source: joined(2) }, 2];
  }
  if (first.source === '[A-Za-z_]' && second?.source === '[\\w.]*' && third?.type === 'words' && third.capture === null
    && !third.count && fourth && writeBlock(fourth) === '(?::.*)?') {
    return [{ type: 'exception', words: third.words, source: first.source + second.source + third.source + '(?::.*)?' }, 4];
  }
  if (isDigit(blocks[from - 1])) return undefined;
  const match = DATE.exec(blocks.slice(from).map((b) => b.source ?? '\n').join(''));
  if (!match) return undefined;
  let length = 0;
  for (let taken = 0; taken < match[0].length;) taken += blocks[from + length++].source!.length;
  // It ends where a block ends, and not inside a longer number.
  if (joined(length) !== match[0] || isDigit(blocks[from + length])) return undefined;
  const fraction = (match[2] ?? '') as '' | '{3}' | '+';
  return [{ type: 'date', date: !!match[1], fraction, source: match[0] }, length];
}

/** Recognizes the presets, then joins neighbouring characters into one text and equal classes into one run. */
function tidy(blocks: Block[]): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const found = preset(blocks, i);
    if (found) {
      out.push(found[0]);
      i += found[1] - 1;
      continue;
    }
    const block = blocks[i];
    const last = out.at(-1);
    if (block.type === 'text' && !block.count && last?.type === 'text' && !last.count) {
      out[out.length - 1] = { ...last, text: last.text + block.text, source: last.source! + block.source };
      continue;
    }
    if (block.type === 'run' && !block.count && last?.type === 'run') {
      const times = last.source!.length / block.source!.length;
      if (Number.isInteger(times) && times < 1000 && last.source === block.source!.repeat(times)) {
        out[out.length - 1] = { ...last, count: `{${times + 1}}`, source: last.source + block.source };
        continue;
      }
    }
    out.push(block);
  }
  return out;
}

const levels = (variants: Block[][]): number => (variants.length > 1 ? 1 : 0) + Math.max(0, ...variants.flat().map(
  (block) => (block.type === 'group' ? levels(block.variants) : block.type === 'words' ? 1 : 0)));

export function parseRegex(regex: string): Regex {
  const ignoreCase = regex.startsWith('(?i)');
  try {
    const variants = read(regex, ignoreCase ? 4 : 0);
    if (levels(variants) > MAX_LEVELS) return { raw: regex, reason: `"one of" is nested more than ${MAX_LEVELS} levels deep` };
    return { ignoreCase, variants };
  } catch (error) {
    if (error instanceof Unreadable) return { raw: regex, reason: error.message };
    // Thousands of open groups exhaust the stack.
    if (error instanceof RangeError) return { raw: regex, reason: 'it is nested too deeply' };
    throw error;
  }
}

// ---- writing ----

const INVISIBLE: Record<string, string> = { '\n': '\\n', '\t': '\\t', '\r': '\\r' };
/** A regex that matches this text and nothing else. */
const literal = (text: string) => quoteMeta(text).replace(/[\x00-\x1f\x7f]/g,
  (c) => INVISIBLE[c] ?? `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`);

const SETS = { digits: '\\d', 'non-space': '\\S', space: '\\s', word: '\\w' };
const open = (capture: Capture, angle?: boolean) =>
  capture === null ? '(?:' : capture ? `(${angle ? '?<' : '?P<'}${capture}>` : '(';

export function writeBlock(block: Block): string {
  if (block.source !== undefined) return block.source;
  switch (block.type) {
    case 'text': {
      const code = literal(block.text);
      return block.count && [...block.text].length > 1 ? `(?:${code})${block.count}` : code + block.count;
    }
    case 'run':
      if (block.set === 'chars') return `[${block.chars}]${block.count}`;
      if (block.set === 'except') return `[^${block.chars}]${block.count}`;
      return SETS[block.set] + block.count;
    case 'any': return '.' + block.count;
    case 'start': return '^';
    case 'end': return '$';
    case 'boundary': return '\\b';
    case 'words': return `${open(block.capture)}${block.words.map(literal).join('|')})${block.count}`;
    case 'group': return `${open(block.capture, block.angle)}${writeVariants(block.variants)})${block.count}`;
    case 'not-start': return `^[^${block.chars}]`;
    case 'exception': return `[A-Za-z_][\\w.]*(?:${block.words.map(literal).join('|')})(?::.*)?`;
    case 'date': {
      const fraction = block.fraction && `\\.\\d${block.fraction}`;
      return `${block.date ? '\\d{4}-\\d\\d-\\d\\d ' : ''}\\d\\d:\\d\\d:\\d\\d${fraction}`;
    }
  }
}

const writeVariants = (variants: Block[][]): string => variants.map((chain) => chain.map(writeBlock).join('')).join('|');

export function writeRegex(regex: Regex): string {
  if ('raw' in regex) return regex.raw;
  return (regex.ignoreCase ? '(?i)' : '') + writeVariants(regex.variants);
}

// ---- editing ----

/** The block with other settings; it is written anew. */
export function editBlock<B extends Block>(block: B, change: Partial<B>): B {
  return { ...block, ...change, source: undefined };
}

/**
 * The "any character" blocks between two digits, as the unescaped dots of an IP address are: most likely a real dot was
 * meant. They are only reported.
 */
export function looseDots(variants: Block[][]): Block[] {
  return variants.flatMap((chain) => chain.flatMap((block, i) => {
    if (block.type === 'group') return looseDots(block.variants);
    const before = chain[i - 1];
    const after = chain[i + 1];
    const dot = block.type === 'any' && !block.count && before?.type === 'text' && /\d$/.test(before.text)
      && after?.type === 'text' && /^\d/.test(after.text);
    return dot ? [block] : [];
  }));
}
