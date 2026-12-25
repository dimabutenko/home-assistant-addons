import dagre from '@dagrejs/dagre';
import { Handle, Panel, Position, ReactFlow } from '@xyflow/react';
import type { Node, NodeProps } from '@xyflow/react';
import { useMemo, useState } from 'react';
import type { SyntheticEvent } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { KindIcon } from './icons.tsx';
import { BUTTONS, INPUTS, LINES, NOWHERE } from './model/controls.ts';
import { componentEdges } from './model/graph.ts';
import type { Component, ComponentEdge } from './model/graph.ts';
import { createComponent } from './model/component.ts';
import { KINDS } from './model/kinds.ts';
import type { Kind } from './model/kinds.ts';
import { LABELS, rate } from './model/metrics.ts';
import type { Counter, Counters } from './model/metrics.ts';
import { Hint, HintMark, Tooltip, useTooltip } from './Tooltip.tsx';
import { useMetrics } from './useMetrics.ts';
import type { Health } from './usePipeline.ts';

const WIDTH = 250;
const HEIGHT = 64;

type ComponentNode = Node<{ component: Component; health?: string; counters?: Counters; rate?: number; nowhere: boolean }, 'component'>;

function ComponentBox({ data }: NodeProps<ComponentNode>) {
  const { component, counters } = data;
  const block = createComponent(component);
  const { kind, title, hint } = block;
  const about = (
    <>
      <strong>{title} · {component.label}</strong>
      <span>{component.name}</span>
      <p>{hint}</p>
      {data.nowhere && <p>{NOWHERE.hint}</p>}
      <span>{component.file}, line {component.line}</span>
      {counters && (
        <dl>
          {(Object.keys(LABELS) as Counter[]).filter((c) => counters[c] !== undefined).map((c) => (
            <div key={c}><dt>{LABELS[c]}</dt><dd>{counters[c]!.toLocaleString('en-US')}</dd></div>
          ))}
        </dl>
      )}
    </>
  );
  return (
    <Tooltip as="div" className={`box component kind-${kind} health-${data.health ?? 'none'}`} content={about}>
      <Handle type="target" position={Position.Left} />
      <KindIcon kind={kind} />
      <div className="names">
        <strong>{title}</strong>
        <span>{component.label}</span>
        {data.nowhere && <span className="nowhere">{NOWHERE.label}</span>}
      </div>
      {data.rate !== undefined && <i className="rate">{data.rate.toFixed(1)}/s</i>}
      <em className="count">{block.count()}</em>
      <HintMark about={component.id} />
      <Handle type="source" position={Position.Right} />
    </Tooltip>
  );
}

const nodeTypes = { component: ComponentBox };

interface Props {
  components: Component[];
  health: Health;
  onOpen: (component: Component) => void;
  /** Absent: nothing can be added now. */
  onAdd?: () => void;
  /** Absent: nothing can be connected now. */
  wiring?: {
    matches: (from: string, to: string) => boolean;
    onConnect: (from: string, to: string) => void;
  };
  onLine: (line: ComponentEdge) => void;
  /** The ids of the blocks whose log lines reach no output. */
  nowhere: ReadonlySet<string>;
}

/** The hint of a line: it has no element of its own to wrap, so the flow reports the events. */
function useLineHint(links: ComponentEdge[]) {
  const [id, setId] = useState('');
  const link = links.find((e) => e.id === id);
  const tip = useTooltip(link && <span>{LINES[link.data ? 'data' : 'config'].hint(link.source, link.target)}</span>);
  const show = (edge: string, x: number, y: number) => {
    setId(edge);
    tip.open({ left: x, top: y, bottom: y + 8, width: 0 });
  };
  /** The line that has the keyboard focus. */
  const focus = (event: SyntheticEvent) => {
    const line = (event.target as Element).closest('.react-flow__edge');
    if (!line?.matches(':focus-visible')) return;
    const { left, top, width, height } = line.getBoundingClientRect();
    show(line.getAttribute('data-id')!, left + width / 2, top + height / 2);
  };
  return { show, focus, close: tip.close, bubble: tip.bubble };
}

export function ComponentGraph({ components, health, onOpen, onAdd, wiring, onLine, nowhere }: Props) {
  const { before, now } = useMetrics();
  const { links, places, edges } = useMemo(() => {
    const links = componentEdges(components);
    const graph = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: 30, ranksep: 90 }).setDefaultEdgeLabel(() => ({}));
    components.forEach((c) => graph.setNode(c.id, { width: WIDTH, height: HEIGHT }));
    links.forEach((e) => graph.setEdge(e.source, e.target));
    dagre.layout(graph);
    const places = components.map((c) => {
      const { x, y } = graph.node(c.id);
      return { x: x! - WIDTH / 2, y: y! - HEIGHT / 2 };
    });
    const edges = links.map((e) => ({
      id: e.id, source: e.source, target: e.target, animated: false, className: e.data ? 'data' : 'config',
    }));
    return { links, places, edges };
  }, [components]);

  const line = useLineHint(links);

  const pick = (id: string | null | undefined) => {
    const link = links.find((e) => e.id === id);
    if (!link) return;
    line.close();
    onLine(link);
  };

  // The counters change every few seconds, the layout only with the files.
  const nodes: ComponentNode[] = components.map((c, i) => ({
    id: c.id, type: 'component', position: places[i], width: WIDTH, height: HEIGHT,
    data: { component: c, health: health[c.id], counters: now?.counters[c.id], rate: rate(c.id, before, now), nowhere: nowhere.has(c.id) },
  }));

  return (
    <ReactFlow
      // Other blocks or lines make another layout: the view is fitted to it again.
      key={[...components.map((c) => c.id), ...links.map((e) => e.id)].join()}
      nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView minZoom={0.1} nodesDraggable={false}
      className={wiring ? 'wirable' : ''} nodesConnectable={!!wiring} connectOnClick={false}
      isValidConnection={(c) => !!wiring?.matches(c.source, c.target)}
      onConnect={(c) => wiring?.onConnect(c.source, c.target)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') pick((e.target as Element).closest('.react-flow__edge')?.getAttribute('data-id'));
      }}
      onNodeClick={(_, node) => onOpen(node.data.component)} onFocus={line.focus} onBlur={line.close}
      onEdgeMouseEnter={(e, edge) => line.show(edge.id, e.clientX, e.clientY)} onEdgeMouseLeave={line.close}
      onEdgeClick={(_, edge) => pick(edge.id)}
    >
      {onAdd && (
        <Panel position="top-left">
          <ActionButton control={BUTTONS.addBlock} className="add-block" onClick={onAdd} />
        </Panel>
      )}
      <Panel position="bottom-left" className="legend">
        {(Object.keys(KINDS) as Exclude<Kind, 'other'>[]).map((kind) => (
          <span key={kind} className={`kind-${kind}`}><KindIcon kind={kind} />{KINDS[kind]}</span>
        ))}
        {(Object.keys(LINES) as (keyof typeof LINES)[]).map((kind) => (
          <div key={kind} className="line-kind">
            <i className={kind} />{LINES[kind].label}<Hint about={LINES[kind].label} text={LINES[kind].legend} />
          </div>
        ))}
        {wiring && <div className="line-kind">Connect<Hint about="Connect" text={INPUTS.wiring} /></div>}
        <small>Left stripe: green = healthy, red = failed</small>
      </Panel>
      {line.bubble}
    </ReactFlow>
  );
}
