import dagre from '@dagrejs/dagre';
import { Handle, Position, ReactFlow } from '@xyflow/react';
import type { Node, NodeProps } from '@xyflow/react';
import { useMemo } from 'react';
import { componentEdges } from './model/graph.ts';
import type { Component } from './model/graph.ts';
import type { Health } from './usePipeline.ts';

const WIDTH = 250;
const HEIGHT = 64;

type ComponentNode = Node<{ component: Component; health?: string }, 'component'>;

function ComponentBox({ data }: NodeProps<ComponentNode>) {
  return (
    <div className={`box component health-${data.health ?? 'none'}`} title={data.health ?? 'health unknown'}>
      <Handle type="target" position={Position.Left} />
      <strong>{data.component.name}</strong>
      <span>{data.component.label}</span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = { component: ComponentBox };

interface Props {
  components: Component[];
  health: Health;
  onOpen: (component: Component) => void;
}

export function ComponentGraph({ components, health, onOpen }: Props) {
  const { nodes, edges } = useMemo(() => {
    const links = componentEdges(components);
    const graph = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: 30, ranksep: 90 }).setDefaultEdgeLabel(() => ({}));
    components.forEach((c) => graph.setNode(c.id, { width: WIDTH, height: HEIGHT }));
    links.forEach((e) => graph.setEdge(e.source, e.target));
    dagre.layout(graph);
    const nodes: ComponentNode[] = components.map((c) => {
      const { x, y } = graph.node(c.id);
      return {
        id: c.id, type: 'component', position: { x: x! - WIDTH / 2, y: y! - HEIGHT / 2 },
        width: WIDTH, height: HEIGHT, data: { component: c, health: health[c.id] },
      };
    });
    const edges = links.map((e) => ({
      id: e.id, source: e.source, target: e.target, animated: false, className: e.data ? 'data' : 'config',
    }));
    return { nodes, edges };
  }, [components, health]);

  return (
    <ReactFlow
      nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView minZoom={0.1} nodesDraggable={false} nodesConnectable={false}
      onNodeClick={(_, node) => onOpen(node.data.component)}
    />
  );
}
