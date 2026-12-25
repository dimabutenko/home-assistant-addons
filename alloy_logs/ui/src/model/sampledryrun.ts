// The sample dry run (backend/dryrun_sample.go): captured lines run together, and how many of them each stage got.
import type { StageData } from './api.ts';
import type { Captured } from './capture.ts';
import type { StageView } from './stagedryrun.ts';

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
}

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

/** The numbers a tile shows: how many lines reached the stage, then what is not zero. */
export function tileCounts(step: SampleStep): [Count, number][] {
  return COUNTS.map((c): [Count, number] => [c, step[c].length]).filter(([, n]) => n > 0);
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
