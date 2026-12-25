// The dry run of stages (backend/dryrun_stages.go): what is sent and what a result says about each stage of the page.
import type { ComponentData, StageData } from './api.ts';
import type { Labels, RunResult } from './dryrun.ts';

export interface Entry {
  timestamp: string;
  line: string;
  labels: Labels;
  metadata: Labels;
}

/** As the backend sends it: the entry is not there for a dropped line. */
export interface StageStep extends Partial<Entry> {
  dropped?: boolean;
  /** Of a line of a sample run that `stage.multiline` joined to an earlier one. */
  joined?: boolean;
  extracted?: Labels;
  unmatched?: boolean;
  unchecked?: string;
  steps?: StageStep[];
}

export interface StageRunResult extends Omit<RunResult, 'steps'> {
  input?: Entry;
  steps: StageStep[];
}

/** An entry between two stages, with the values extracted so far. */
export interface State extends Entry {
  extracted: Labels;
}

export type Field = 'line' | 'labels' | 'metadata' | 'timestamp' | 'extracted';

export interface StageView {
  status: 'changed' | 'same' | 'dropped' | 'skipped' | 'unmatched' | 'unchecked';
  /** What differs between `before` and `after`. */
  fields: Field[];
  /** Not set for a stage that did not run. */
  before?: State;
  /** Not set for a stage that did not run or that dropped the line. */
  after?: State;
  /** Why the effect is not shown. */
  reason?: string;
}

const encoder = new TextEncoder();

/**
 * The text of the component in `built`, the file as it is with the changes that are not saved. They are all inside the
 * component, so it begins where it did and grows as much as the file.
 */
export function pendingText(source: string, { start, end }: Pick<ComponentData, 'start' | 'end'>, built: string): string {
  const bytes = encoder.encode(built);
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.slice(start, end + bytes.length - encoder.encode(source).length));
}

/** The label names in the selectors of the `stage.match` blocks, each once: the inputs that decide which stages run. */
export function selectorNames(stages: StageData[]): string[] {
  const names = stages.flatMap((stage) => {
    const selector = stage.type === 'match' ? stage.args.find((a) => a.name === 'selector')?.raw ?? '' : '';
    // Only the part in braces: a line filter behind it may hold anything.
    const matchers = /\{((?:\\.|[^}])*)\}/.exec(selector)?.[1] ?? '';
    const own = [...matchers.matchAll(/(?:^|,)\s*([A-Za-z_]\w*)\s*(?:=~|!=|!~|=)\s*(?:\\?"(?:\\\\.|[^"\\])*\\?"|`[^`]*`)/g)];
    return [...own.map((m) => m[1]), ...selectorNames(stage.stages)];
  });
  return [...new Set(names)];
}

const same = (a: Labels, b: Labels) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([name, value]) => b[name] === value);

export function differences(before: State, after: State): Field[] {
  const fields: [Field, boolean][] = [
    ['line', before.line !== after.line],
    ['labels', !same(before.labels, after.labels)],
    ['metadata', !same(before.metadata, after.metadata)],
    ['timestamp', before.timestamp !== after.timestamp],
    ['extracted', !same(before.extracted, after.extracted)],
  ];
  return fields.filter(([, differs]) => differs).map(([field]) => field);
}

/** What the run says about every stage, by the offset of its block. The steps are in the order of the stages. */
export function stageViews(stages: StageData[], result: StageRunResult): Map<number, StageView> {
  const views = new Map<number, StageView>();
  const walk = (list: StageData[], steps: StageStep[], input: State | undefined) => {
    let state = input;
    list.forEach((stage, i) => {
      const step = state && steps[i];
      let view: StageView = { status: 'skipped', fields: [] };
      if (step) {
        const before = state!;
        if (step.dropped) view = { status: 'dropped', fields: [], before };
        else {
          const after: State = {
            timestamp: step.timestamp!, line: step.line!, labels: step.labels!, metadata: step.metadata!, extracted: step.extracted ?? {},
          };
          const fields = differences(before, after);
          const status = step.unchecked ? 'unchecked' : step.unmatched ? 'unmatched' : fields.length ? 'changed' : 'same';
          view = { status, fields, before, after, reason: step.unchecked };
        }
      }
      views.set(stage.start, view);
      walk(stage.stages, step?.steps ?? [], step && !step.unmatched ? state : undefined);
      state = view.after;
    });
  };
  const { input } = result;
  // Alloy starts the extracted values with the labels.
  walk(stages, result.steps, input && { ...input, extracted: input.labels });
  return views;
}

const STATUS: Record<StageView['status'], string> = {
  changed: 'changed', same: 'unchanged', dropped: 'dropped here', skipped: 'not reached', unmatched: 'no match',
  unchecked: 'not checkable',
};

/** The mark of a tile. */
export function mark({ status, fields }: StageView): string {
  return status === 'changed' ? `changed: ${fields.join(', ')}` : STATUS[status];
}

/** The entry after the last stage; undefined: a stage drops the line. */
export function finalState(stages: StageData[], views: Map<number, StageView>): State | undefined {
  const last = stages.at(-1);
  return last && views.get(last.start)?.after;
}
