import { useEffect, useMemo, useRef, useState } from 'react';
import type { FileData, StageData } from './model/api.ts';
import type { ProcessComponent } from './model/component.ts';
import { inputLabels } from './model/dryrun.ts';
import type { Labels } from './model/dryrun.ts';
import { filterChoices, joined, pairedCounts, sampleLines, stageCounts, triedViews } from './model/sampledryrun.ts';
import type { Count, Filter, SampleStatus } from './model/sampledryrun.ts';
import type { Captured } from './model/capture.ts';
import { pendingText, selectorNames, stageViews } from './model/stagedryrun.ts';
import type { StageRunResult } from './model/stagedryrun.ts';
import { useCapture } from './useCapture.ts';
import type { ChainEditor } from './useChain.ts';

interface Input {
  id: string;
  line: string;
  values: Labels;
  extra: [string, string][];
}

interface Run {
  body: string;
  result?: StageRunResult;
  error?: string;
}

const POLL = 2000;
/** Polls in a row that may fail before the run is given up. */
const RETRIES = 5;

/** What a finished run leaves for a comparison with it. */
interface Previous {
  id: string;
  stages: StageData[];
  status: SampleStatus;
}

/** A sample run as it is started. */
interface Request {
  /** The pending text of the component. */
  text: string;
  /** The captured lines of the page at the start, as JSON: a comparison runs other ones, those of its base. */
  source: string;
  lines: Captured[];
  stages: StageData[];
  /** Set for a comparison. */
  base?: Previous;
}

/** The last sample run: what was sent and what is known about its job. */
interface Sample extends Request {
  component: string;
  id?: string;
  status?: SampleStatus;
  error?: string;
}

/** What a click on a number of a stage chose. */
export interface Choice {
  key: number;
  count: Count;
}

/** A line of the run that is shown stage by stage; `before` is that of the run it is compared with. */
interface Picked {
  n: number;
  result?: StageRunResult;
  before?: StageRunResult;
  error?: string;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(reply.error ?? `HTTP ${response.status}`), { status: response.status });
  return reply as T;
}

const cancelJob = (id: string) => call<SampleStatus>(`api/dryrun/sample/${id}`, { method: 'DELETE', keepalive: true });

/**
 * Starts, polls and cancels the job of a sample dry run. The job outlives the side panel and is cancelled when the shown
 * component changes.
 */
function useSampleJob(component: string) {
  const [kept, setSample] = useState<Sample>();
  const sample = kept?.component === component ? kept : undefined;
  // The last run that is done: what a comparison is against.
  const [done, setDone] = useState<Previous & Request & { component: string }>();
  const finished = done?.component === component ? done : undefined;
  const job = useRef<{ id?: string; cancelled?: boolean; left?: boolean }>({});
  useEffect(() => () => {
    const own = job.current;
    own.left = true;
    if (own.id) void cancelJob(own.id).catch(() => {});
    setSample(undefined);
    setDone(undefined);
  }, [component]);

  const start = async (request: Request) => {
    const { text, lines, base } = request;
    const body = JSON.stringify(base ? { component: text, base: base.id } : { component: text, lines });
    const own: typeof job.current = {};
    job.current = own;
    const first: Sample = { component, ...request };
    const update = (change: Partial<Sample>) => {
      if (job.current === own && !own.left) setSample((s) => ({ ...(s ?? first), ...change }));
    };
    setSample(first);
    try {
      const { id } = await call<{ id: string }>('api/dryrun/sample', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      own.id = id;
      update({ id });
      if (own.cancelled || own.left) await cancelJob(id);
      for (let failed = 0; !own.left;) {
        try {
          const status = await call<SampleStatus>(`api/dryrun/sample/${id}`);
          failed = 0;
          update({ status });
          if (status.state === 'done' && job.current === own && !own.left) setDone({ component, ...request, id, status });
          if (status.state !== 'running') return;
        } catch (e) {
          if ((e as { status?: number }).status === 404 || ++failed >= RETRIES) throw e;
        }
        await new Promise((resolve) => setTimeout(resolve, POLL));
      }
    } catch (e) {
      // The backend does not keep the run that this one was to be compared with.
      const gone = base && !own.id && (e as { status?: number }).status === 404;
      if (gone) setDone(undefined);
      update({ error: (e as Error).message + (gone ? ': use Run all' : '') });
    }
  };

  const cancel = () => {
    const own = job.current;
    own.cancelled = true;
    // A failure shows in the next poll.
    if (own.id) void cancelJob(own.id).then((status) => setSample((s) => s && { ...s, status })).catch(() => {});
  };

  const running = !!sample && !sample.error && (!sample.status || sample.status.state === 'running');
  return { sample, finished, running, start, cancel };
}

const empty = (id: string): Input => ({ id, line: '', values: {}, extra: [] });

/**
 * The input of the dry run of the shown loki.process and its last result. Kept while the side panel shows other things, and
 * shown only while the stages and the input are those of the run.
 */
export function useStageDryRun(component: ProcessComponent | undefined, editor: ChainEditor | undefined, file: FileData | undefined) {
  const id = component?.data.id ?? '';
  const [kept, setInput] = useState(() => empty(id));
  const input = kept.id === id ? kept : empty(id);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Run>();
  // Which run the stages show: the last one that was started.
  const [mode, setMode] = useState<'line' | 'sample'>('line');
  const [filter, setFilter] = useState<Filter>();
  const [choice, setChoice] = useState<Choice>();
  const [picked, setPicked] = useState<Picked>();
  const job = useSampleJob(id);
  // The newest pick wins over a slower earlier one.
  const picking = useRef(0);
  // Kept here: the lines stay while the side panel shows a stage.
  const capture = useCapture(id ? [id] : []);

  const stages = (component && editor ? editor.blocks : []) as StageData[];
  const names = selectorNames(stages);
  const labels = inputLabels([...names.map((n): [string, string] => [n, input.values[n] ?? '']), ...input.extra]);
  const text = useMemo(
    () => (component && editor && file ? pendingText(file.source, component.data, editor.chain.build(editor.tree)) : ''),
    [component, editor?.chain, editor?.tree, file],
  );
  const body = JSON.stringify({ component: text, line: input.line, labels });
  const shown = last?.body === body ? last : undefined;
  const lineViews = useMemo(() => shown?.result && stageViews(stages, shown.result), [shown, editor?.blocks]);

  const lines = sampleLines(capture.lines, filter);
  const source = JSON.stringify(lines);
  const ran = mode === 'sample' && job.sample?.text === text && job.sample.source === source ? job.sample : undefined;
  const before = useMemo(
    () => (ran?.base ? pairedCounts(stages, ran.base.stages, stageCounts(ran.base.stages, ran.base.status)) : undefined),
    [ran?.base, editor?.blocks],
  );
  const counts = useMemo(() => ran?.status && stageCounts(stages, ran.status), [ran?.status, editor?.blocks]);
  const open = ran ? picked : undefined;
  const pickedViews = useMemo(
    () => (open?.result && counts ? triedViews(stageViews(stages, open.result), counts) : undefined),
    [open?.result, counts],
  );

  const startSample = (request: Request) => {
    setMode('sample');
    setChoice(undefined);
    unpick();
    void job.start(request);
  };
  const runAll = () => startSample({ text, source, lines, stages });
  const compare = () => {
    const base = job.finished!;
    startSample({ text, source, lines: base.lines, stages, base: { id: base.id, stages: base.stages, status: base.status } });
  };
  const unpick = () => {
    picking.current++;
    setPicked(undefined);
  };
  const choose = (next: Choice) => {
    setChoice(next);
    unpick();
  };
  const pick = async (n: number) => {
    const at = ++picking.current;
    setPicked({ n });
    const done = (change: Partial<Picked>) => at === picking.current && setPicked({ n, ...change });
    const line = (id: string) => call<StageRunResult>(`api/dryrun/sample/${id}/lines/${n}`);
    try {
      const [result, before] = await Promise.all([line(ran!.id!), ran!.base ? line(ran!.base.id) : undefined]);
      done({ result, before });
    } catch (e) {
      done({ error: (e as Error).message });
    }
  };

  const run = async () => {
    setMode('line');
    setBusy(true);
    try {
      const response = await fetch('api/dryrun/stages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const reply = await response.json().catch(() => ({}));
      setLast(response.ok ? { body, result: reply } : { body, error: reply.error ?? `HTTP ${response.status}` });
    } catch (e) {
      setLast({ body, error: (e as Error).message });
    }
    setBusy(false);
  };

  const single = mode === 'line';
  return {
    capture, names, stages, input, busy, run,
    /** What the last run says about each stage; for a sample, about the picked line. */
    views: single ? lineViews : pickedViews,
    set: (change: Partial<Input>) => setInput({ ...input, ...change }),
    /** true: there is a result of other stages or input. */
    outdated: single && !!last && !shown,
    error: single ? shown?.error : undefined,
    result: single ? shown?.result : undefined,
    sample: {
      lines, filter, setFilter, runAll, compare, cancel: job.cancel, running: job.running,
      /** The number of lines of a comparison; not set while the stages are those of the last finished run. */
      comparable: job.finished && job.finished.text !== text ? job.finished.lines.length : undefined,
      choices: filterChoices(names, capture.lines),
      /** The job, whether or not the stages and lines are still those of the run. */
      job: mode === 'sample' ? job.sample : undefined,
      outdated: mode === 'sample' && !!job.sample && !ran,
      ran, choice, choose, picked: open, pick, unpick,
      /** The numbers of the tiles; not shown while one line is picked. */
      counts: open ? undefined : counts,
      /** Of a comparison: the numbers of the run before. */
      before: open ? undefined : before,
      choiceStep: choice && counts?.get(choice.key),
      joined: !!counts && joined(counts),
    },
  };
}

export type StageDryRunState = ReturnType<typeof useStageDryRun>;
