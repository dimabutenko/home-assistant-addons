// View A of the debugger: the places of the cards and frames, what a card says, how far the path of a line went and
// what the two panels below the canvas show.
import { difference, table } from './debug.ts';
import type { Ending, Row, Status, Step, TableRow } from './debug.ts';

export const CARD_WIDTH = 196;
export const CARD_HEIGHT = 88;
export const GAP = 32;
/** The head of an open match. */
export const HEAD = 44;
export const PADDING = 10;

/** The id of the card after the last stage; the other ids are the paths of the rows, "0" the input. */
export const OUTPUT = 'out';

export interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** An open match: a frame around its own chain. */
  frame: boolean;
}

export interface Link {
  source: string;
  target: string;
}

interface Size {
  /** Along the chain. */
  main: number;
  /** Across it. */
  cross: number;
}

/**
 * Left to right, or top to bottom when `vertical`. All chains, also the inner ones, have the same middle line, at 0
 * across the chain, so every link is straight. Frames come before what they hold.
 */
export function flowLayout(rows: readonly Row[], open: ReadonlySet<string>, vertical: boolean): { boxes: Box[]; links: Link[] } {
  const boxes: Box[] = [];
  const links: Link[] = [];
  const framed = (row: Row) => row.children.length > 0 && open.has(row.path);
  const size = (row: Row): Size => {
    if (!framed(row)) {
      return vertical ? { main: CARD_HEIGHT, cross: CARD_WIDTH } : { main: CARD_WIDTH, cross: CARD_HEIGHT };
    }
    const inner = row.children.map(size);
    const main = inner.reduce((sum, s) => sum + s.main, GAP * (inner.length - 1));
    const cross = Math.max(...inner.map((s) => s.cross));
    // The head is above the chain: across it on both sides, so that the middle stays, or before its first card.
    return vertical ? { main: HEAD + main + PADDING, cross: cross + 2 * PADDING }
      : { main: main + 2 * PADDING, cross: cross + 2 * HEAD };
  };
  const add = (id: string, at: number, { main, cross }: Size, frame: boolean) => boxes.push(vertical
    ? { id, x: -cross / 2, y: at, width: cross, height: main, frame }
    : { id, x: at, y: -cross / 2, width: main, height: cross, frame });

  /** Places a chain from `at` on; `ids` are the cards around the rows. */
  const place = (list: readonly Row[], at: number, first?: string, last?: string) => {
    let previous = first;
    const join = (id: string) => {
      if (previous !== undefined) links.push({ source: previous, target: id });
      previous = id;
    };
    for (const row of list) {
      const own = size(row);
      join(row.path);
      add(row.path, at, own, framed(row));
      if (framed(row)) place(row.children, at + (vertical ? HEAD : PADDING));
      at += own.main + GAP;
    }
    if (last !== undefined) join(last);
    return at;
  };

  const card: Size = vertical ? { main: CARD_HEIGHT, cross: CARD_WIDTH } : { main: CARD_WIDTH, cross: CARD_HEIGHT };
  add('0', 0, card, false);
  const end = place(rows, card.main + GAP, '0', OUTPUT);
  add(OUTPUT, end, card, false);
  return { boxes, links };
}

/** "3 passed, 1 changed", in the order of the statuses. */
export function counts(statuses: readonly Status[]): string {
  const found = new Map<Status, number>();
  for (const status of statuses) found.set(status, (found.get(status) ?? 0) + 1);
  return [...found].map(([status, n]) => `${n} ${status}`).join(', ');
}

/** What a stage did to a line, in a few words. */
export function changes(step: Step): string {
  const { before, after } = step;
  if (!before || !after) return step.status;
  const parts: string[] = [];
  if (before.line !== after.line) parts.push('line changed');
  const rows = table(step).filter((r) => r.changed);
  const nouns = { labels: ['label', 'labels'], extracted: ['value', 'values'], metadata: ['metadata', 'metadata'] } as const;
  for (const group of ['labels', 'extracted', 'metadata'] as const) {
    const of = rows.filter((r) => r.group === group);
    const say = (n: number, verb: string) => {
      if (n) parts.push(`${n} ${nouns[group][n === 1 ? 0 : 1]} ${verb}`);
    };
    say(of.filter((r) => r.before === undefined).length, group === 'extracted' ? 'extracted' : 'added');
    say(of.filter((r) => r.before !== undefined && r.after !== undefined).length, 'changed');
    say(of.filter((r) => r.after === undefined).length, 'removed');
  }
  if (before.time !== after.time) parts.push('time changed');
  return parts.join(', ') || step.status;
}

export interface Said {
  /** The status for the colour, "count" for several lines, "" without a line. */
  mark: string;
  text: string;
}

/** The text of the card of a stage or of the input, from what the selected lines did. */
export function cardText(path: string, walks: readonly ReadonlyMap<string, Step>[]): Said {
  if (!walks.length) return { mark: '', text: '' };
  const steps = walks.map((w) => w.get(path) ?? { status: 'not reached' as const });
  if (walks.length > 1) {
    return { mark: 'count', text: path === '0' ? `${walks.length} lines` : counts(steps.map((s) => s.status)) };
  }
  const [step] = steps;
  if (step.status === 'input') return { mark: step.status, text: 'received' };
  return { mark: step.status, text: step.status === 'changed' ? changes(step) : step.status };
}

export function outputText(endings: readonly Ending[]): Said {
  if (!endings.length) return { mark: '', text: '' };
  const out = endings.filter((e) => e.kind === 'out').length;
  if (endings.length > 1) return { mark: 'count', text: `${out} of ${endings.length} out` };
  return out ? { mark: 'out', text: 'out' } : { mark: 'not reached', text: 'not reached' };
}

export interface Path {
  /** The cards the path of the line leads to: the link into one of them is highlighted. */
  reached: Set<string>;
  /** The cards the line did not enter. */
  faded: Set<string>;
}

/** How far one line went. A skipped match is passed by: the path goes through it, not into it. */
export function linePath(rows: readonly Row[], steps: ReadonlyMap<string, Step>, out: boolean): Path {
  const reached = new Set<string>();
  const faded = new Set<string>();
  const card = (id: string, status: Status, inSkipped: boolean) => {
    if (status !== 'not reached' && !inSkipped) reached.add(id);
    if (status === 'not reached' || status === 'skipped') faded.add(id);
  };
  const visit = (list: readonly Row[], inSkipped: boolean) => {
    for (const row of list) {
      const status = steps.get(row.path)?.status ?? 'not reached';
      card(row.path, status, inSkipped);
      visit(row.children, inSkipped || status === 'skipped');
    }
  };
  card('0', steps.get('0')?.status ?? 'not reached', false);
  visit(rows, false);
  card(OUTPUT, out ? 'passed' : 'not reached', false);
  return { reached, faded };
}

/** The margin of a card which is brought into the view. */
const MARGIN = 16;

/**
 * How far to move the view along one axis so that a card of `length` at `start` is visible in `view`: 0 if it already
 * is. A card larger than the view is visible while its start is in the first half of it.
 */
export function reveal(start: number, length: number, view: number): number {
  const fits = length <= view - 2 * MARGIN;
  if (start >= 0 && (fits ? start + length <= view : start < view / 2)) return 0;
  return (fits ? (view - length) / 2 : MARGIN) - start;
}

export interface Value {
  name: string;
  value: string;
  /** "new", "removed", "was …" or "". */
  mark: string;
}

export interface Panel {
  /** Absent: the line did not come here, or did not come out. */
  line?: { head: string; marked: string; tail: string };
  groups: { name: string; values: Value[] }[];
}

/**
 * "Came in" and "Went out of this step" of one line; at the input only the first. A line which did not come out, or was
 * joined into another, has no second panel.
 */
export function panels(step: Step): { in: Panel; out?: Panel } {
  const input = step.status === 'input';
  const before = input ? step.after : step.before;
  const after = input || step.status === 'joined' ? undefined : step.after;
  const rows = table(input || after ? step : { status: step.status, before });
  const diff = before && after ? difference(before.line, after.line) : undefined;
  const panel = (out: boolean): Panel => {
    const state = out ? after : before;
    const groups: Panel['groups'] = [];
    for (const group of ['labels', 'extracted', 'metadata', 'time'] as const) {
      const values = rows.filter((r) => r.group === group).flatMap((row) => value(row, out));
      if (values.length && state) groups.push({ name: group === 'metadata' ? 'structured metadata' : group, values });
    }
    if (!state) return { groups };
    const line = diff ? { head: diff.head, marked: out ? diff.after : diff.before, tail: diff.tail }
      : { head: state.line, marked: '', tail: '' };
    return { line, groups };
  };
  return { in: panel(false), out: after && panel(true) };
}

function value(row: TableRow, out: boolean): Value[] {
  const { name, before, after, changed } = row;
  // A time which is not set.
  if (row.group === 'time' && !(out ? after : before)) return [];
  if (!out) return before === undefined ? [] : [{ name, value: before, mark: '' }];
  if (after === undefined) return before === undefined ? [] : [{ name, value: before, mark: 'removed' }];
  return [{ name, value: after, mark: !changed ? '' : before === undefined ? 'new' : `was ${before}` }];
}
