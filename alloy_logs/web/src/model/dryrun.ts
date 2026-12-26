// The dry run of relabel rules (backend/dryrun_rules.go): what is sent and how a result is read.
import type { ComponentData, NodeData } from './api.ts';
import { RULE_FIELDS } from './rule.ts';

export type Labels = Record<string, string>;

export interface Step {
  dropped?: boolean;
  labels: Labels | null;
}

export interface RunResult {
  steps: Step[];
  peakRss: number;
  durationMs: number;
}

/** The component as the dry run gets it: its rules as they are now, saved or not. */
export function componentText({ name, label }: Pick<ComponentData, 'name' | 'label'>, rules: NodeData[]): string {
  return `${name} "${label}" {\n${rules.map((r) => `${r.raw}\n`).join('')}}\n`;
}

/** The names in the literal `source_labels` of the rules, each once, in the order of the rules. */
export function sourceNames(rules: NodeData[]): string[] {
  const field = RULE_FIELDS.find((f) => f.name === 'source_labels')!;
  const names = rules.flatMap((rule) => {
    const arg = rule.args.find((a) => a.name === field.name);
    const value = arg && field.read(arg.raw);
    return value && !value.expression ? value.text.split(',').map((n) => n.trim()).filter(Boolean) : [];
  });
  return [...new Set(names)];
}

/** An empty value is a label that is not there; of two rows with a name the later one counts. */
export function inputLabels(rows: [string, string][]): Labels {
  return Object.fromEntries(rows.map(([name, value]) => [name.trim(), value]).filter(([name, value]) => name && value));
}

export interface Change {
  name: string;
  value: string;
  kind: 'same' | 'added' | 'changed' | 'removed';
  /** The value before a change. */
  old?: string;
}

/** The labels after a rule, by name, with what the rule did to each. */
export function changes(before: Labels, after: Labels): Change[] {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return names.map((name) => {
    if (!(name in after)) return { name, value: before[name], kind: 'removed' };
    if (!(name in before)) return { name, value: after[name], kind: 'added' };
    if (before[name] === after[name]) return { name, value: after[name], kind: 'same' };
    return { name, value: after[name], kind: 'changed', old: before[name] };
  });
}

/** Labels that begin with `__` are removed after the last rule. */
export const isTemporary = (name: string) => name.startsWith('__');

export function cost({ peakRss, durationMs }: RunResult): string {
  const time = `${(durationMs / 1000).toFixed(1)} s`;
  return peakRss ? `${time}, peak memory ${Math.round(peakRss / 2 ** 20)} MiB` : `${time}, peak memory not measured`;
}
