import { Handle, MarkerType, Position, ReactFlow } from '@xyflow/react';
import type { Node, NodeProps } from '@xyflow/react';
import { useMemo } from 'react';
import { layoutChain } from './model/layout.ts';
import { createStage } from './model/stage.ts';
import type { Stage } from './model/stage.ts';
import type { StageData } from './model/api.ts';

type StageNode = Node<{ stage: Stage }, 'stage'>;

function StageBox({ data }: NodeProps<StageNode>) {
  const { stage } = data;
  const caption = stage.data.comment.split('\n')[0];
  return (
    <div className={`box stage ${stage.children.length ? 'frame' : ''}`}>
      <Handle type="target" position={Position.Top} />
      <strong>{stage.title}</strong>
      <code>{stage.summary()}</code>
      {caption && <span>{caption}</span>}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = { stage: StageBox };

export function StageGraph({ stages, onSelect }: { stages: StageData[]; onSelect: (stage: Stage) => void }) {
  const { nodes, edges } = useMemo(() => {
    const { boxes, links } = layoutChain(stages.map(createStage));
    const nodes: StageNode[] = boxes.map((b) => ({
      id: b.id, type: 'stage', parentId: b.parentId, position: { x: b.x, y: b.y }, width: b.width, height: b.height,
      data: { stage: b.stage },
    }));
    const edges = links.map((l) => ({
      id: `${l.source}>${l.target}`, source: l.source, target: l.target, markerEnd: { type: MarkerType.ArrowClosed },
    }));
    return { nodes, edges };
  }, [stages]);

  // A chain is tall: start readable at its top instead of fitting all of it into the window.
  return (
    <ReactFlow
      nodes={nodes} edges={edges} nodeTypes={nodeTypes} defaultViewport={{ x: 40, y: 30, zoom: 0.9 }} minZoom={0.1}
      nodesDraggable={false} nodesConnectable={false} panOnScroll
      onNodeClick={(_, node) => onSelect(node.data.stage)}
    />
  );
}
