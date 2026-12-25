// What a component is for: the kind gives the colour and the icon of its card. The types are declared in component.ts.
import type { ComponentData } from './api.ts';
import { createComponent } from './component.ts';

export type Kind = 'rules' | 'source' | 'processing' | 'output' | 'other';

export const KINDS: Record<Exclude<Kind, 'other'>, string> = {
  rules: 'Label rules', source: 'Source', processing: 'Processing', output: 'Output',
};

export function describe(name: string): { kind: Kind; title: string } {
  const data: ComponentData = {
    id: '', name, label: '', comment: '', commentStart: 0, line: 0, start: 0, end: 0, raw: '', args: [], stages: [], refs: [], rules: [],
  };
  const { kind, title } = createComponent(data);
  return { kind, title };
}
