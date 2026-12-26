// What the block editor does with the blocks of regex.ts: names them, offers new ones and changes a chain. A change
// returns new variants and keeps every block it does not touch, so their text is written back unchanged.
import { editBlock } from './regex.ts';
import type { Block, Capture } from './regex.ts';

/**
 * A chain is [variant, block, variant, …] with an odd length: the variant of the expression, then per group the block
 * and its variant. A block is its chain and its index in it.
 */
export type Path = readonly number[];

export type Group = Extract<Block, { type: 'group' }>;

export function chainAt(variants: Block[][], chain: Path): Block[] {
  return chain.length === 1 ? variants[chain[0]] : chainAt((variants[chain[0]][chain[1]] as Group).variants, chain.slice(2));
}

export function blockAt(variants: Block[][], at: Path): Block | undefined {
  return chainAt(variants, at.slice(0, -1))[at[at.length - 1]];
}

const set = <T>(list: T[], at: number, item: T) => list.map((old, i) => (i === at ? item : old));
const spliced = <T>(list: T[], at: number, length: number, ...items: T[]) =>
  [...list.slice(0, at), ...items, ...list.slice(at + length)];

/** The variants with another chain at this place. */
function inChain(variants: Block[][], chain: Path, change: (blocks: Block[]) => Block[]): Block[][] {
  const [variant, block, ...rest] = chain;
  return variants.map((blocks, i) => {
    if (i !== variant) return blocks;
    if (block === undefined) return change(blocks);
    const group = blocks[block] as Group;
    return set(blocks, block, { ...group, variants: inChain(group.variants, rest, change) });
  });
}

const splice = (variants: Block[][], at: Path, length: number, ...blocks: Block[]) =>
  inChain(variants, at.slice(0, -1), (chain) => spliced(chain, at[at.length - 1], length, ...blocks));

export const insert = (variants: Block[][], at: Path, block: Block) => splice(variants, at, 0, block);
export const replace = (variants: Block[][], at: Path, block: Block) => splice(variants, at, 1, block);
export const remove = (variants: Block[][], at: Path) => splice(variants, at, 1);

/** The block one place to the left or to the right; the caller keeps it inside the chain. */
export function move(variants: Block[][], at: Path, by: -1 | 1): Block[][] {
  const index = at[at.length - 1];
  return inChain(variants, at.slice(0, -1), (chain) => set(set(chain, index, chain[index + by]), index + by, chain[index]));
}

const group = (variants: Block[][], capture: Capture = null): Group => ({ type: 'group', variants, capture, count: '' });

/** "or": one more variant of a group or of a list of words; any other block becomes "this or …". */
export function addOr(variants: Block[][], at: Path): Block[][] {
  const block = blockAt(variants, at)!;
  if (block.type === 'group') return replace(variants, at, { ...block, variants: [...block.variants, []] });
  if (block.type === 'words') return replace(variants, at, editBlock(block, { words: [...block.words, 'word'] }));
  return replace(variants, at, group([[block], []]));
}

/** A variant of the group at `at`, or of the whole expression when `at` is empty. */
export function removeVariant(variants: Block[][], at: Path, variant: number): Block[][] {
  if (!at.length) return spliced(variants, variant, 1);
  const block = blockAt(variants, at) as Group;
  const rest = spliced(block.variants, variant, 1);
  // A group that says nothing any more gives way to its blocks.
  if (rest.length === 1 && block.capture === null && !block.count) return splice(variants, at, 1, ...rest[0]);
  return replace(variants, at, { ...block, variants: rest });
}

export const captured = (block: Block) => (block.type === 'group' || block.type === 'words') && block.capture !== null;

/** A name for a captured piece that no other one has: Alloy rejects two groups of one name. */
export function freeName(variants: Block[][]): string {
  const taken = new Set<string>();
  const visit = (chains: Block[][]) => chains.flat().forEach((block) => {
    if ((block.type === 'group' || block.type === 'words') && block.capture) taken.add(block.capture);
    if (block.type === 'group') visit(block.variants);
  });
  visit(variants);
  let name = 'value';
  for (let i = 2; taken.has(name); i++) name = `value${i}`;
  return name;
}

/** Captures the block, or takes the capture away. */
export function setCapture(variants: Block[][], at: Path, capture: Capture): Block[][] {
  const block = blockAt(variants, at)!;
  if (block.type === 'words') return replace(variants, at, editBlock(block, { capture }));
  if (block.type !== 'group') return capture === null ? variants : replace(variants, at, group([[block]], capture));
  if (capture === null && block.variants.length === 1 && !block.count) return splice(variants, at, 1, ...block.variants[0]);
  return replace(variants, at, { ...block, capture });
}

// ---- names ----

const SHOWN: Record<string, string> = { '\n': '⏎', '\t': '⇥', '\r': '␍', '\x1b': '␛' };
/** Text with its invisible characters as signs, and back. */
export const show = (text: string) => text.replace(/[\n\t\r\x1b]/g, (c) => SHOWN[c]);
export const hidden = (text: string) => text.replace(/[⏎⇥␍␛]/g, (sign) => Object.keys(SHOWN).find((c) => SHOWN[c] === sign)!);

const COUNTS: Record<string, string> = { '?': 'optional', '+': 'one or more', '*': 'any number, or none' };

export function describeCount(count: string): string {
  if (!count) return '';
  const lazy = count.length > 1 && count.endsWith('?') ? ', as few as possible' : '';
  const greedy = lazy ? count.slice(0, -1) : count;
  const bounds = /^\{(\d+)(,(\d*))?\}$/.exec(greedy);
  if (!bounds) return COUNTS[greedy] + lazy;
  const [, min, comma, max] = bounds;
  return (!comma ? `${min} times` : max ? `${min} to ${max} times` : `${min} or more`) + lazy;
}

const IN_CLASS: Record<string, string> = { '\\s': 'space', '\\d': 'digit', '\\w': 'letter', ' ': 'space', '\\n': '⏎', '\\t': '⇥' };
/** The inside of the brackets, item by item. */
const classList = (chars: string) =>
  (chars.match(/\[:\^?\w+:\]|\\[pP]\{\^?\w+\}|\\x\{\w+\}|\\x\w\w|(?:\\.|[^\\])-(?:\\.|.)|\\.|./gsu) ?? [])
    .map((item) => IN_CLASS[item] ?? show(item.replace(/^\\(?=[^\dA-Za-z])/, ''))).join('  ');

export const RUNS = {
  digits: 'digits', 'non-space': 'non-space', space: 'space', word: 'letters, digits, _', chars: 'one of the characters',
  except: 'all except',
};

export interface Label {
  kind: string;
  value: string;
}

/** What a chip of the block says. A group has its blocks in place of a value. */
export function describe(block: Block): Label {
  const say = (kind: string, value: string, ...more: string[]): Label => ({ kind: [kind, ...more].filter(Boolean).join(' · '), value });
  const capture = (name: Capture) => (name === null ? '' : name ? `captured as "${name}"` : 'captured');
  switch (block.type) {
    case 'text': return say('text', show(block.text).replace(/^ | $/g, '␣'), describeCount(block.count));
    case 'run': {
      const value = block.set === 'chars' || block.set === 'except' ? classList(block.chars!) : block.set === 'digits' ? '0-9' : '…';
      return say(RUNS[block.set], value, describeCount(block.count));
    }
    case 'any': return block.count
      ? say('any character', 'any text', describeCount(block.count)) : say('any character', '•');
    case 'start': return say('anchor', 'line start');
    case 'end': return say('anchor', 'line end');
    case 'boundary': return say('anchor', 'word boundary');
    case 'words': return say('one of words', block.words.map(show).join('  |  '), capture(block.capture), describeCount(block.count));
    case 'group': return say(block.variants.length > 1 ? 'one of variants' : 'group', '', capture(block.capture), describeCount(block.count));
    case 'not-start': return say('line does not start with', classList(block.chars));
    case 'exception': return say('exception line', `…${block.words.join(' / …')}`);
    case 'date': return say('preset', `${block.date ? 'date and time' : 'time'}${block.fraction ? ', fraction' : ''}`);
  }
}

// ---- new blocks ----

export interface Offer {
  name: string;
  hint: string;
  make: () => Block;
}

const offer = (name: string, hint: string, make: Offer['make']): Offer => ({ name, hint, make });
const word = (text: string): Block => ({ type: 'text', text, count: '' });

export const OFFERS: readonly Offer[] = [
  offer('Text', 'exactly these characters', () => word('text')),
  offer('Digits', 'a number', () => ({ type: 'run', set: 'digits', count: '+' })),
  offer('Non-space', 'a word: anything up to a space', () => ({ type: 'run', set: 'non-space', count: '+' })),
  offer('Spaces', 'spaces and tabs', () => ({ type: 'run', set: 'space', count: '+' })),
  offer('Letters and digits', 'letters, digits, underscore', () => ({ type: 'run', set: 'word', count: '+' })),
  offer('One of the characters', 'a set you type', () => ({ type: 'run', set: 'chars', chars: 'abc', count: '' })),
  offer('All except', 'anything but these characters', () => ({ type: 'run', set: 'except', chars: '"', count: '+' })),
  offer('Any text', 'as little as needed', () => ({ type: 'any', count: '*?' })),
  offer('Line start', 'anchor', () => ({ type: 'start' })),
  offer('Line end', 'anchor', () => ({ type: 'end' })),
  offer('Word boundary', 'the edge of a word', () => ({ type: 'boundary' })),
  offer('New line', 'the ⏎ character', () => word('\n')),
  offer('One of words', 'such as LOAD or UNLOAD', () => ({ type: 'words', words: ['first', 'second'], capture: null, count: '' })),
  offer('One of variants', 'each variant is its own chain of blocks', () => group([[word('first')], [word('second')]])),
  offer('Captured piece', 'a part to take out or replace',
    () => group([[{ type: 'run', set: 'non-space', count: '+' }]], '')),
  offer('Date and time', 'preset', () => ({ type: 'date', date: true, fraction: '' })),
  offer('Exception line', 'preset', () => ({ type: 'exception', words: ['Error', 'Exception', 'Interrupt', 'Exit'] })),
  offer('Line does not start with', 'preset, for continuation lines', () => ({ type: 'not-start', chars: '\\s\\]\\})' })),
];

export function search(text: string): readonly Offer[] {
  const wanted = text.trim().toLowerCase();
  return OFFERS.filter(({ name, hint }) => `${name} ${hint}`.toLowerCase().includes(wanted));
}

// ---- blocks from a selection in a line ----

/** A piece selected in a line: its text, and whether the line begins with it. */
export interface Picked {
  text: string;
  atStart: boolean;
}

/** The blocks a selected piece can become: only those that match it. `.` takes a new line only in a whole value. */
export function pickedOffers(text: string, wholeValue: boolean): { name: string; block: Block }[] {
  const offers: { name: string; block: Block }[] = [{ name: 'This text', block: word(text) }];
  if (/^\d+$/.test(text)) offers.push({ name: 'A number', block: { type: 'run', set: 'digits', count: '+' } });
  // \S of RE2 is all but ASCII white space.
  if (/^[^\t\n\f\r ]+$/.test(text)) offers.push({ name: 'A word', block: { type: 'run', set: 'non-space', count: '+' } });
  if (wholeValue || !text.includes('\n')) offers.push({ name: 'Any text', block: { type: 'any', count: '*?' } });
  return offers;
}

/**
 * The block after the selected one, else at the end of the last variant. With `lineStart`, an empty chain of the whole
 * expression also gets the anchor. `at` is where the block is now.
 */
export function addPicked(variants: Block[][], selected: Path | undefined, block: Block, lineStart: boolean):
  { variants: Block[][]; at: Path } {
  const chain = selected ? selected.slice(0, -1) : [variants.length - 1];
  const index = selected ? selected[selected.length - 1] + 1 : chainAt(variants, chain).length;
  const anchored = lineStart && chain.length === 1 && !chainAt(variants, chain).length;
  const at = [...chain, anchored ? 1 : index];
  const before = anchored ? insert(variants, [...chain, 0], { type: 'start' }) : variants;
  return { variants: insert(before, at, block), at };
}
