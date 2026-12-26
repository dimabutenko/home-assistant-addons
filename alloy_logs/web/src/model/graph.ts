// Components of all files and the edges between them, from the references in the source.
import type { ComponentData, PipelineData } from './api.ts';

export interface Component extends ComponentData {
  file: string;
}

export interface ComponentEdge {
  id: string;
  source: string;
  target: string;
  /** true: log entries flow along the edge (forward_to -> receiver); false: the target only uses an export of the source. */
  data: boolean;
  /** The attribute of the referring component. */
  attr: string;
}

export function components(pipeline: Pick<PipelineData, 'files'>): Component[] {
  return pipeline.files.flatMap((f) => f.components.map((c) => ({ ...c, file: f.name })));
}

export function componentEdges(all: Component[]): ComponentEdge[] {
  return all.flatMap((c) =>
    c.refs.map((ref) => {
      const data = ref.export === 'receiver';
      const [source, target] = data ? [c.id, ref.target] : [ref.target, c.id];
      return { id: `${source}>${target}:${ref.attr}`, source, target, data, attr: ref.attr };
    }),
  );
}
