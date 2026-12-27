// The step messages of the debugger (backend/debug.go and patch 4): what each stage did to a recorded line.
import type { StageData } from './api.ts';

/** GET pipeline/api/debug/recording. */
export interface RecordState {
  recording: string;
  component: string;
  running: boolean;
  /** Why it ended: empty while it runs and after Stop. */
  reason: string;
  error: string;
  seq: number;
  /** Entries with a lower id are gone. */
  oldest: number;
  lost: number;
  settleMs: number;
  now: number;
  /** When the recording ended, 0 while it runs. */
  ended: number;
  /** Only in an answer to `after=0`. */
  stages?: StageData[];
  breakpoint?: Breakpoint;
  /** New and changed ones, oldest first. */
  entries: Entry[];
}

export interface Entry {
  id: number;
  time: string;
  line: string;
  /** The stage of the last message. */
  last: string;
  /** The entry this one was joined into, 0 if that one is not recorded. */
  into?: number;
  incomplete: boolean;
  steps: number;
  /** When the last message came. */
  at: number;
  /** It meets the breakpoint. */
  bp?: boolean;
}

/** One condition on a stage, "0" the input. */
export interface Condition {
  stage: string;
  when: 'reaches' | 'matches' | 'dropped';
  /** RE2, only for `matches`. */
  expression?: string;
}

export interface Breakpoint extends Condition {
  armed: boolean;
  /** The first line after it was armed, and the stage it met it at. */
  hit?: { id: number; stage: string };
}

/** The entries after an answer: the changed ones replace theirs; those below `oldest` are gone, but the one of the hit. */
export function mergeEntries(entries: readonly Entry[], changed: readonly Entry[], oldest: number, hit?: number): Entry[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const entry of changed) byId.set(entry.id, entry);
  return [...byId.values()].filter((e) => e.id >= oldest || e.id === hit).sort((a, b) => a.id - b.id);
}

/** The next newer marked entry; without a current line the oldest one. */
export function nextMarked(entries: readonly Entry[], current: number | undefined): Entry | undefined {
  return entries.find((e) => e.bp && e.id > (current ?? 0));
}

export interface State {
  time: string;
  line: string;
  labels: Record<string, string>;
  meta: Record<string, string>;
  extracted: Record<string, unknown>;
}

/** A message holds a field only if the stage changed it. */
export interface Message extends Partial<State> {
  gen: number;
  id: number;
  n: number;
  stage: string;
  into?: number;
}

const FIELDS = ['time', 'line', 'labels', 'meta', 'extracted'] as const;

/** A stage as a row of the tree; its path is its number by position: "31", "31.2". */
export interface Row {
  path: string;
  depth: number;
  stage: StageData;
  children: Row[];
}

export function stageRows(stages: readonly StageData[], parent = '', depth = 0): Row[] {
  return stages.map((stage, i) => {
    const path = parent ? `${parent}.${i + 1}` : `${i + 1}`;
    return { path, depth, stage, children: stageRows(stage.stages, path, depth + 1) };
  });
}

/** All rows in the order of the file. */
export function flatRows(rows: readonly Row[]): Row[] {
  return rows.flatMap((row) => [row, ...flatRows(row.children)]);
}

/** The stage a line reaches after the message of `last`; "" after the last stage. */
export function nextStage(rows: readonly Row[], last: string): string {
  let list = rows;
  let next: Row | undefined;
  if (last === '0') {
    next = rows[0];
  } else {
    const parts = last.split('.').map(Number);
    for (const part of parts.slice(0, -1)) list = list[part - 1]?.children ?? [];
    next = list[parts[parts.length - 1]];
    // After the last inner stage comes the message of the match itself.
    if (!next) return parts.slice(0, -1).join('.');
  }
  while (next?.children.length) next = next.children[0];
  return next?.path ?? '';
}

export type Ending =
  | { kind: 'out' | 'running' | 'incomplete' }
  | { kind: 'joined'; into: number }
  | { kind: 'dropped'; stage: string };

export function ending(
  entry: Entry, rows: readonly Row[], rec: Pick<RecordState, 'running' | 'ended' | 'now' | 'settleMs'>,
): Ending {
  if (entry.into !== undefined) return { kind: 'joined', into: entry.into };
  if (entry.last === String(rows.length)) return { kind: 'out' };
  if (entry.incomplete) return { kind: 'incomplete' };
  // A line which was held when the recording ended is not known to be dropped.
  if (rec.running) {
    if (rec.now - entry.at < rec.settleMs) return { kind: 'running' };
  } else if (rec.ended - entry.at < rec.settleMs) {
    return { kind: 'incomplete' };
  }
  return { kind: 'dropped', stage: nextStage(rows, entry.last) };
}

export type Status = 'input' | 'passed' | 'changed' | 'entered' | 'skipped' | 'dropped' | 'joined' | 'not reached';

export interface Step {
  status: Status;
  /** Absent: the input, or the line did not come here. */
  before?: State;
  /** Absent: the line did not come out. */
  after?: State;
}

const EMPTY: State = { time: '', line: '', labels: {}, meta: {}, extracted: {} };

function merge(state: State, message: Message): State {
  const next = { ...state };
  for (const field of FIELDS) {
    if (message[field] !== undefined) Object.assign(next, { [field]: message[field] });
  }
  return next;
}

/** What one line did at every row, "0" the input. */
export function walk(rows: readonly Row[], messages: readonly Message[], end: Ending): Map<string, Step> {
  // The state around the message of a stage, and before the first message from inside a match.
  const seen = new Map<string, { before: State; after: State; message: Message }>();
  const inner = new Map<string, State>();
  let state = EMPTY;
  for (const message of messages) {
    const before = state;
    state = merge(state, message);
    seen.set(message.stage, { before, after: state, message });
    const parts = message.stage.split('.');
    for (let n = 1; n < parts.length; n++) {
      const match = parts.slice(0, n).join('.');
      if (!inner.has(match)) inner.set(match, before);
    }
  }
  // A line dropped by the first inner stage did enter the match, with no message from inside.
  if (end.kind === 'dropped') {
    const parts = end.stage.split('.');
    for (let n = 1; n < parts.length; n++) {
      const match = parts.slice(0, n).join('.');
      if (!inner.has(match)) inner.set(match, state);
    }
  }

  const steps = new Map<string, Step>();
  const input = seen.get('0');
  steps.set('0', input ? { status: 'input', after: input.after } : { status: 'not reached' });

  const visit = (row: Row, skipped: State | undefined) => {
    const found = seen.get(row.path);
    const entered = inner.get(row.path);
    let step: Step;
    let skippedInside = skipped;
    if (skipped) {
      step = { status: 'skipped', before: skipped, after: skipped };
    } else if (found) {
      const { message, after } = found;
      const before = entered ?? found.before;
      let status: Status;
      if (message.into !== undefined) status = 'joined';
      else if (row.children.length) status = entered ? 'entered' : 'skipped';
      else status = FIELDS.some((f) => message[f] !== undefined) ? 'changed' : 'passed';
      if (status === 'skipped') skippedInside = before;
      step = { status, before, after };
    } else if (end.kind === 'dropped' && end.stage === row.path) {
      step = { status: 'dropped', before: state };
    } else if (entered) {
      step = { status: 'entered', before: entered };
    } else {
      step = { status: 'not reached' };
    }
    steps.set(row.path, step);
    for (const child of row.children) visit(child, skippedInside);
  };
  for (const row of rows) visit(row, undefined);
  return steps;
}

export interface Diff {
  head: string;
  before: string;
  after: string;
  tail: string;
}

/** The common beginning and end of two lines, and what is between them in each. */
export function difference(before: string, after: string): Diff {
  // By code points: a pair of surrogates is not cut.
  const a = [...before];
  const b = [...after];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return {
    head: a.slice(0, head).join(''),
    before: a.slice(head, a.length - tail).join(''),
    after: b.slice(head, b.length - tail).join(''),
    tail: a.slice(a.length - tail).join(''),
  };
}

export interface TableRow {
  group: 'labels' | 'extracted' | 'metadata' | 'time';
  name: string;
  before?: string;
  after?: string;
  changed: boolean;
}

/** The values before and after a step; at the input both columns are the input. */
export function table(step: Step): TableRow[] {
  const before = step.before ?? step.after;
  const after = step.after;
  if (!before) return [];
  const text = (value: unknown) => (value === undefined ? undefined : typeof value === 'string' ? value : JSON.stringify(value));
  const row = (group: TableRow['group'], name: string, was: unknown, is: unknown): TableRow => {
    const b = text(was);
    const a = text(is);
    return { group, name, before: b, after: a, changed: !!after && a !== b };
  };
  const rows = (group: TableRow['group'], was: Record<string, unknown>, is: Record<string, unknown>) =>
    [...new Set([...Object.keys(was), ...Object.keys(is)])].sort().map((name) => row(group, name, was[name], is[name]));
  return [
    ...rows('labels', before.labels, after?.labels ?? {}),
    ...rows('extracted', before.extracted, after?.extracted ?? {}),
    ...rows('metadata', before.meta, after?.meta ?? {}),
    row('time', 'time', before.time, after?.time),
  ];
}
