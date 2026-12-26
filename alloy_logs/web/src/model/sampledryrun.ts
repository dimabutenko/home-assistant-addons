// The sample dry run (backend/dryrun_sample.go): captured lines run together, and how many of them each stage got.
import type { StageData } from './api.ts';
import type { Captured } from './capture.ts';
import type { Entry, StageRunResult, StageView } from './stagedryrun.ts';

export const COUNTS = ['reached', 'changed', 'dropped', 'joined', 'unmatched'] as const;
export type Count = (typeof COUNTS)[number];

export const COUNT_NAMES: Record<Count, string> = {
  reached: 'reached', changed: 'changed', dropped: 'dropped', joined: 'joined', unmatched: 'no match',
};

/** As the backend sends it: numbers of lines of the run. */
export interface SampleStep extends Record<Count, number[]> {
  unchecked?: string;
  steps?: SampleStep[];
}

export interface SampleStatus {
  state: 'running' | 'done' | 'failed' | 'cancelled';
  error: string;
  /** Prefixes; `total` grows when lines enter a `stage.match`. */
  done: number;
  total: number;
  peakRss: number;
  durationMs: number;
  steps: SampleStep[];
  /** Of a comparison that is done: the lines that end differently than in the run before. */
  outcome?: Outcome;
}

export const OUTCOMES = ['changed', 'nowDropped', 'nowKept'] as const;
export type Outcome = Record<(typeof OUTCOMES)[number], number[]>;

export const OUTCOME_NAMES: Record<keyof Outcome, string> = {
  changed: 'End differently', nowDropped: 'No longer come out', nowKept: 'Come out now',
};

const NOT_REACHED: SampleStep = { reached: [], changed: [], dropped: [], joined: [], unmatched: [] };

/**
 * The counts of every stage that has them, by the offset of its block. A finished run has no step for a stage that no line
 * came to; a running or stopped one has none for a stage it did not try, so that stage gets no entry.
 */
export function stageCounts(stages: StageData[], { state, steps }: SampleStatus): Map<number, SampleStep> {
  const counts = new Map<number, SampleStep>();
  const walk = (list: StageData[], own: SampleStep[]) => list.forEach((stage, i) => {
    const step = own[i] ?? (state === 'done' ? NOT_REACHED : undefined);
    if (step) counts.set(stage.start, step);
    walk(stage.stages, step?.steps ?? []);
  });
  walk(stages, steps);
  return counts;
}

/**
 * The numbers a tile shows: how many lines reached the stage, then what is not zero. With the numbers of the run before,
 * also what is zero now and was not; `was` is set where the number differs.
 */
export function tileCounts(step: SampleStep, before?: SampleStep): { count: Count; now: number; was?: number }[] {
  return COUNTS.map((count) => {
    const now = step[count].length;
    const was = before?.[count].length;
    return was === undefined || was === now ? { count, now } : { count, now, was };
  }).filter(({ now, was }) => now > 0 || !!was);
}

/**
 * What a block says, to find a stage again after a change. `raw` of a saved stage.match is its text in the file, without
 * the changes inside it, so such a stage is named by its own arguments and its stages.
 */
function stageText(stage: StageData): string {
  if (stage.type !== 'match' || stage.start < 0) return stage.raw.replace(/^\s+/gm, '');
  return JSON.stringify([stage.args.map((a) => [a.name, a.raw]), stage.stages.map(stageText)]);
}

/** The stages of the whole tree by their text; equal texts are told apart by their order. */
function byText(stages: StageData[]): Map<string, number> {
  const out = new Map<string, number>();
  const seen = new Map<string, number>();
  const walk = (list: StageData[]) => list.forEach((stage) => {
    const text = stageText(stage);
    const n = seen.get(text) ?? 0;
    seen.set(text, n + 1);
    out.set(JSON.stringify([text, n]), stage.start);
    walk(stage.stages);
  });
  walk(stages);
  return out;
}

/** The numbers that the run before has for the stages of now, by their offsets of now. A new or edited stage has none. */
export function pairedCounts(stages: StageData[], old: StageData[], counts: Map<number, SampleStep>): Map<number, SampleStep> {
  const before = byText(old);
  const out = new Map<number, SampleStep>();
  for (const [text, key] of byText(stages)) {
    const step = counts.get(before.get(text) ?? NaN);
    if (step) out.set(key, step);
  }
  return out;
}

/** The entry of a line after the last stage of a finished run; undefined: it did not come out. */
export function finalEntry({ input, steps }: StageRunResult): Entry | undefined {
  const last = steps.at(-1);
  return !last ? input : last.dropped ? undefined : (last as Entry);
}

export const joined = (counts: Map<number, SampleStep>) => [...counts.values()].some((s) => s.joined.length > 0);

/** The view of one line, without the stages the run did not try: they are not "not reached". */
export function triedViews(views: Map<number, StageView>, counts: Map<number, SampleStep>): Map<number, StageView> {
  return new Map([...views].filter(([key]) => counts.has(key)));
}

export interface Filter {
  name: string;
  value: string;
}

/** The values that the captured lines have for the labels of the selectors, with the number of lines of each. */
export function filterChoices(names: string[], lines: Captured[]): (Filter & { count: number })[] {
  return names.flatMap((name) => {
    const counts = new Map<string, number>();
    for (const { labels } of lines) {
      if (labels[name]) counts.set(labels[name], (counts.get(labels[name]) ?? 0) + 1);
    }
    return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([value, count]) => ({ name, value, count }));
  });
}

/** The lines of the sample. A filter that no line matches any more does not count. */
export function sampleLines(lines: Captured[], filter: Filter | undefined): Captured[] {
  const own = filter ? lines.filter((l) => l.labels[filter.name] === filter.value) : lines;
  return own.length ? own : lines;
}
