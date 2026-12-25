import { useState } from 'react';
import type { NodeData } from './model/api.ts';
import type { RelabelComponent } from './model/component.ts';
import { componentText, inputLabels, sourceNames } from './model/dryrun.ts';
import type { Labels, RunResult } from './model/dryrun.ts';

/** A result and what it was made from. */
interface Run {
  body: string;
  labels: Labels;
  result?: RunResult;
  error?: string;
}

/** The inputs of the dry run of one component and its last result, shown only while rules and inputs are those of the run. */
export function useDryRun(component: RelabelComponent, rules: NodeData[]) {
  const [values, setValues] = useState<Labels>({});
  const [extra, setExtra] = useState<[string, string][]>([]);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Run>();

  const names = sourceNames(rules);
  const labels = inputLabels([...names.map((n): [string, string] => [n, values[n] ?? '']), ...extra]);
  const body = JSON.stringify({ component: componentText(component.data, rules), labels });

  const run = async () => {
    setBusy(true);
    try {
      const response = await fetch('api/dryrun/rules', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const reply = await response.json().catch(() => ({}));
      setLast(response.ok
        ? { body, labels, result: reply }
        : { body, labels, error: reply.error ?? `HTTP ${response.status}` });
    } catch (e) {
      setLast({ body, labels, error: (e as Error).message });
    }
    setBusy(false);
  };

  const shown = last?.body === body ? last : undefined;
  return {
    names, values, setValues, extra, setExtra, busy, run,
    /** true: there is a result of other rules or inputs. */
    outdated: !!last && !shown,
    error: shown?.error,
    result: shown?.result,
    input: shown?.labels,
  };
}

export type DryRunState = ReturnType<typeof useDryRun>;
