import { useMemo, useState } from 'react';
import type { FileData, StageData } from './model/api.ts';
import type { ProcessComponent } from './model/component.ts';
import { inputLabels } from './model/dryrun.ts';
import type { Labels } from './model/dryrun.ts';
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
  const views = useMemo(() => shown?.result && stageViews(stages, shown.result), [shown, editor?.blocks]);

  const run = async () => {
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

  return {
    capture, names, stages, input, busy, run, views,
    set: (change: Partial<Input>) => setInput({ ...input, ...change }),
    /** true: there is a result of other stages or input. */
    outdated: !!last && !shown,
    error: shown?.error,
    result: shown?.result,
  };
}

export type StageDryRunState = ReturnType<typeof useStageDryRun>;
