// View A of the debugger: the places of the cards and frames, what a card says, how far the path of a line went and
// what the two panels below the canvas show.
import { difference, SOURCE, table } from './debug.ts';
import type { DebugBlock, Ending, Row, RuleGroup, RuleWalk, State, Status, Step, TableRow } from './debug.ts';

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

/** What the chain is laid out from: a stage, or a step of the path before the input. */
export interface Node {
  path: string;
  children: readonly Node[];
}

/** The frame of a rules component. */
export const frameId = (component: string) => `rules:${component}`;

/** The source and, per rules component, a frame around its rules: the cards before the input. */
export function pathNodes(groups: readonly RuleGroup[]): Node[] {
  return [
    { path: SOURCE, children: [] },
    ...groups.map((g) => ({ path: frameId(g.component), children: g.rows.map((r) => ({ path: r.id, children: [] })) })),
  ];
}

/** The frame of a place of a block, by the path of its first stage. */
export const blockId = (path: string) => `block:${path}`;

/** The chain with a frame around the stages of every place. */
export function blockNodes(rows: readonly Row[], blocks: readonly DebugBlock[]): Node[] {
  const out: Node[] = [];
  for (let i = 0; i < rows.length;) {
    const block = blocks.find((b) => b.at === rows[i].path);
    const run = rows.slice(i, i + (block?.stages ?? 1)).map((row) =>
      ({ path: row.path, children: blockNodes(row.children, blocks) }));
    if (block) out.push({ path: blockId(block.at), children: run });
    else out.push(...run);
    i += run.length;
  }
  return out;
}

/** Adds the frames to a path of a line: the line comes to one with any of its stages, and passes by one with none. */
export function blockPath({ reached, faded }: Path, nodes: readonly Node[]) {
  for (const node of nodes) {
    blockPath({ reached, faded }, node.children);
    if (!node.path.startsWith(blockId(''))) continue;
    if (node.children.some((c) => reached.has(c.path))) reached.add(node.path);
    if (node.children.every((c) => faded.has(c.path))) faded.add(node.path);
  }
}

/**
 * Left to right, or top to bottom when `vertical`. All chains, also the inner ones, have the same middle line, at 0
 * across the chain, so every link is straight. Frames come before what they hold.
 */
export function flowLayout(
  rows: readonly Node[], open: ReadonlySet<string>, vertical: boolean, before: readonly Node[] = [],
): { boxes: Box[]; links: Link[] } {
  const boxes: Box[] = [];
  const links: Link[] = [];
  const framed = (row: Node) => row.children.length > 0 && open.has(row.path);
  const size = (row: Node): Size => {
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
  const place = (list: readonly Node[], at: number, first?: string, last?: string) => {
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
  const end = place([...before, { path: '0', children: [] }, ...rows], 0, undefined, OUTPUT);
  add(OUTPUT, end, card, false);
  return { boxes, links };
}

/** "3 passed, 1 changed", in the order of the statuses. */
export function counts(statuses: readonly string[]): string {
  const found = new Map<string, number>();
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

/**
 * The same before the input. A rule the line did not come to is faded, as is a frame of which all rules are; a source
 * which applied no rules is passed by like a skipped match.
 */
export function rulePath(groups: readonly RuleGroup[], steps: ReadonlyMap<string, RuleWalk>): Path {
  const reached = new Set<string>();
  const faded = new Set<string>();
  const card = (id: string, statuses: readonly RuleWalk['status'][]) => {
    if (statuses.some((s) => s !== 'not reached')) reached.add(id);
    if (statuses.every((s) => s === 'not reached' || s === 'skipped')) faded.add(id);
  };
  const status = (id: string) => steps.get(id)?.status ?? 'not reached';
  card(SOURCE, [status(SOURCE)]);
  for (const group of groups) {
    const own = group.rows.map((r) => status(r.id));
    card(frameId(group.component), own);
    group.rows.forEach((row, i) => {
      // Skipped rules are inside the frame: no link between them is taken.
      card(row.id, [own[i]]);
      if (own[i] === 'skipped') reached.delete(row.id);
    });
  }
  return { reached, faded };
}

/** A step of the path as the panels take it: the line stays, the labels change. A dropped line does not come out. */
export function ruleStep({ status, before, after, ignored }: RuleWalk, line: string): Step {
  const state = (labels: Record<string, string>): State => ({ time: '', line, labels, meta: {}, extracted: {} });
  if (status === 'read') return { status: 'input', after: after && state(after) };
  return {
    status: status === 'changed' ? 'changed' : status === 'dropped' ? 'dropped' : 'passed',
    before: before && state(before),
    after: after && (status !== 'dropped' || ignored) ? state(after) : undefined,
  };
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
