// The step messages of the debugger (backend/debug.go and patch 4): what each stage did to a recorded line. Before the
// input, its path from the source (backend/debug_path.go): what each relabel rule did to its labels.
import type { StageData } from './api.ts';

/** One place of a reusable block: a run of sibling stages of the expansion (backend/debug_blocks.go). */
export interface DebugBlock {
  /** The path of the first one, and how many siblings the place has. */
  at: string;
  stages: number;
  title: string;
  /** The one above the stage.use. */
  comment?: string;
}

/** The places of the blocks; both are absent without one. */
export interface BlockView {
  blocks?: DebugBlock[];
  /** By the path of a stage, the position to open in the file as written, where the two differ. */
  edit?: Record<string, string>;
}

/** GET pipeline/api/debug/stages: what a recording would have, before one. */
export interface StageView extends BlockView {
  stages: StageData[];
}

/** GET pipeline/api/debug/recording. */
export interface RecordState extends BlockView {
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
  /** Only in an answer to `after=0`; absent in a recording without one. */
  path?: DebugPath;
  /** Sources whose stream was refused or has ended. */
  sourceErrors?: { component: string; error: string }[];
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
  /** Its steps have begun to come. */
  arrived: boolean;
  /** The source component which read it; absent when no message of a source was joined to it. */
  source?: string;
  /** Where a rule, or with rule 0 a component left without labels, dropped it. */
  dropped?: RuleRef;
  /** The replay of the rules does not give what Alloy did. */
  differs?: boolean;
  noRules?: boolean;
}

export interface RuleRef {
  component: string;
  /** From 1. */
  rule: number;
}

/** The labels after one rule; rule 0 is what the source read. */
export interface RuleStep extends RuleRef {
  labels: Record<string, string>;
  dropped?: boolean;
}

export interface PathSet {
  component: string;
  /** The component which holds the rule blocks, when that is another one. */
  rulesOf?: string;
  rules: string[];
  /** The first rule which cannot be replayed, `error` why. */
  unknown?: number;
  error?: string;
}

export interface DebugPath {
  sources: string[];
  /** Each one before those it forwards to. */
  components: PathSet[];
  /** The component ids from a source to the last one before the loki.process. */
  chains: string[][];
  /** The components in front of which the path ends. */
  ends: string[];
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

/** Whether a stage.use is among the stages, so that the expansion has other ones. */
export function hasBlocks(stages: readonly StageData[]): boolean {
  return stages.some((stage) => stage.type === 'use' || hasBlocks(stage.stages));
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
  | { kind: 'out' | 'running' | 'incomplete' | 'unarrived' }
  | { kind: 'ruled'; component: string; rule: number }
  | { kind: 'joined'; into: number }
  | { kind: 'dropped'; stage: string };

export function ending(
  entry: Entry, rows: readonly Row[], rec: Pick<RecordState, 'running' | 'ended' | 'now' | 'settleMs'>,
): Ending {
  if (!entry.arrived) {
    if (entry.dropped) return { kind: 'ruled', ...entry.dropped };
    if (rec.running) return { kind: rec.now - entry.at < rec.settleMs ? 'running' : 'unarrived' };
    return { kind: rec.ended - entry.at < rec.settleMs ? 'incomplete' : 'unarrived' };
  }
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

/** A rule of the path as a row of the tree, or with rule 0 the source. */
export interface RuleRow {
  /** "source" or "<component>#<rule>": no stage has such a path. */
  id: string;
  component: string;
  rule: number;
  raw: string;
}

export const SOURCE = 'source';

export interface RuleGroup {
  component: string;
  /** The component which holds the rules. */
  holder: string;
  rows: RuleRow[];
  unknown?: number;
  error?: string;
}

/** What the path needs to know of a line. */
export type Traced = Pick<Entry, 'source' | 'dropped' | 'noRules'>;

/** The chain a line went: of those of its source the first which has every component its rules name. */
export function chainOf(path: DebugPath, line: Traced, steps: readonly RuleStep[] = []): string[] {
  const named = [...steps.map((s) => s.component), ...(line.dropped ? [line.dropped.component] : [])];
  const chains = path.chains.filter((c) => c[0] === line.source);
  return chains.find((c) => named.every((id) => c.includes(id))) ?? chains[0] ?? [];
}

/** The components with rules of these chains, in the order of the path. */
export function ruleGroups(path: DebugPath, chains: readonly (readonly string[])[]): RuleGroup[] {
  const shown = new Set(chains.flat());
  return path.components.filter((c) => shown.has(c.component) && c.rules.length).map((c) => ({
    component: c.component,
    holder: c.rulesOf ?? c.component,
    rows: c.rules.map((raw, i) => ({ id: `${c.component}#${i + 1}`, component: c.component, rule: i + 1, raw })),
    unknown: c.unknown,
    error: c.error,
  }));
}

/**
 * The components with rules on the way of one line, for a view which shows a single chain. Without a line of a known
 * source: those which every chain has.
 */
export function lineGroups(path: DebugPath, line: Traced | undefined, steps: readonly RuleStep[] = []): RuleGroup[] {
  if (line?.source) return ruleGroups(path, [chainOf(path, line, steps)]);
  return ruleGroups(path, path.chains).filter((g) => path.chains.every((c) => c.includes(g.component)));
}

export type RuleStatus = 'read' | 'changed' | 'passed' | 'dropped' | 'skipped' | 'unknown' | 'not reached';

export interface RuleWalk {
  status: RuleStatus;
  /** Absent: the line did not come here, or this is the source. */
  before?: Record<string, string>;
  after?: Record<string, string>;
  /** A rule of the syslog source which drops: the entry goes on. */
  ignored?: boolean;
}

const same = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([name, value]) => b[name] === value);

/** A source forwards without the `__` labels. */
const forwarded = (labels: Record<string, string>) =>
  Object.fromEntries(Object.entries(labels).filter(([name]) => !name.startsWith('__')));

/** What one line did at the source and at every rule of `groups`; `steps` is empty without a message of the source. */
export function walkRules(
  path: DebugPath, groups: readonly RuleGroup[], line: Traced, steps: readonly RuleStep[],
): Map<string, RuleWalk> {
  const done = new Map<string, RuleWalk>();
  let previous: RuleStep | undefined;
  for (const step of steps) {
    if (!previous) {
      done.set(SOURCE, { status: 'read', after: step.labels });
    } else {
      const left = previous.component !== step.component && previous.component.startsWith('loki.source.');
      const before = left ? forwarded(previous.labels) : previous.labels;
      done.set(`${step.component}#${step.rule}`, {
        status: step.dropped ? 'dropped' : same(before, step.labels) ? 'passed' : 'changed',
        before,
        after: step.labels,
        ignored: step.dropped && step.component.startsWith('loki.source.syslog.'),
      });
    }
    previous = step;
  }
  // From the first rule which cannot be replayed nothing of the chain is known.
  const chain = chainOf(path, line, steps);
  const unknown = new Map<string, number>();
  let lost = false;
  for (const id of chain) {
    const set = path.components.find((c) => c.component === id);
    if (lost) unknown.set(id, 1);
    else if (set?.unknown !== undefined) unknown.set(id, set.unknown);
    lost ||= set?.unknown !== undefined;
  }
  if (!done.has(SOURCE)) done.set(SOURCE, { status: 'not reached' });
  for (const group of groups) {
    for (const row of group.rows) {
      if (done.has(row.id)) continue;
      let status: RuleStatus = 'not reached';
      if (line.noRules && row.component === chain[0]) status = 'skipped';
      else if (steps.length && !line.dropped && row.rule >= (unknown.get(row.component) ?? Infinity)) status = 'unknown';
      done.set(row.id, { status });
    }
  }
  return done;
}

/** The labels of a step of the path as rows of the values table. */
export function labelRows({ before, after }: RuleWalk): TableRow[] {
  const state = (labels: Record<string, string>): State => ({ ...EMPTY, labels });
  return table({ status: 'passed', before: before && state(before), after: after && state(after) })
    .filter((row) => row.group === 'labels');
}

/** A label set as Alloy writes it, by name. */
export function labelText(labels: Record<string, string>): string {
  return `{${Object.keys(labels).sort().map((name) => `${name}=${JSON.stringify(labels[name])}`).join(', ')}}`;
}

/** The action of a rule block and what is inside it on one line. */
export function ruleText(raw: string): { action: string; body: string } {
  const body = raw.slice(raw.indexOf('{') + 1, raw.lastIndexOf('}')).split('\n')
    .map((line) => line.trim().replace(/\s*=\s*/, ' = ')).filter((line) => line && !line.startsWith('//')).join(', ');
  return { action: /(?:^|\n|\{)\s*action\s*=\s*"(\w+)"/.exec(raw)?.[1] ?? 'replace', body };
}
