import { Handle, MarkerType, Panel, Position, ReactFlow, useNodesState } from '@xyflow/react';
import type { Edge, Node, NodeProps, ReactFlowInstance } from '@xyflow/react';
import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { ActionButton } from './ActionButton.tsx';
import { BlockText } from './BlockText.tsx';
import { BUTTONS } from './model/controls.ts';
import { dropTarget, layoutChain } from './model/layout.ts';
import type { Drop } from './model/layout.ts';
import { createStage, dropsByReason } from './model/stage.ts';
import { COUNT_NAMES, tileCounts } from './model/sampledryrun.ts';
import type { Count, SampleStep } from './model/sampledryrun.ts';
import { mark } from './model/stagedryrun.ts';
import type { StageView } from './model/stagedryrun.ts';
import { Hint } from './Tooltip.tsx';
import type { Stage } from './model/stage.ts';
import type { StageData } from './model/api.ts';
import { useMetrics } from './useMetrics.ts';

type StageNode = Node<{ stage?: Stage }>;

/** What the last dry run says, by the key of a stage. A context for the same reason as Drops. */
const DryRuns = createContext<Map<number, StageView> | undefined>(undefined);

/** The numbers of the last sample run, by the key of a stage. */
const Sample = createContext<{
  counts?: Map<number, SampleStep>;
  /** Of a comparison: the numbers of the run before. */
  before?: Map<number, SampleStep>;
  onCount?: (key: number, count: Count) => void;
}>({});

/** By reason: the dropped lines, and how many stages count under it. A context, so a new sample does not reset a drag. */
const Drops = createContext<{ lines?: Record<string, number>; stages: Record<string, number> }>({ stages: {} });

function StageBox({ data }: NodeProps<StageNode>) {
  const stage = data.stage!;
  const added = stage.data.start < 0;
  const { lines, stages } = useContext(Drops);
  const reason = added ? undefined : stage.dropReason();
  const shared = reason === undefined ? 0 : stages[reason] ?? 0;
  const view = useContext(DryRuns)?.get(stage.data.start);
  const { counts, before, onCount } = useContext(Sample);
  const step = counts?.get(stage.data.start);
  const old = before?.get(stage.data.start);
  const numbers = step && tileCounts(step, old);
  const sampled = !step ? '' : step.dropped.length ? 'dry-dropped' : !step.reached.length ? 'dry-skipped' : '';
  return (
    <div className={`box stage ${stage.children.length ? 'frame' : ''} ${added ? 'added' : ''} ${view ? `dry-${view.status}` : ''} ${sampled}`}>
      <Handle type="target" position={Position.Top} />
      <BlockText title={stage.title} summary={added ? 'new, not saved' : stage.summary()} comment={stage.data.comment} />
      {lines && reason !== undefined && (
        <span className="drops">
          {(lines[reason] ?? 0).toLocaleString('en-US')} dropped{shared > 1 ? `, ${shared} stages` : ''}
        </span>
      )}
      {view && <span className={`dry-mark ${view.status}`}>{mark(view)}</span>}
      {step && numbers && (
        <span className="dry-mark counts">
          {numbers.map(({ count, now, was }) => (
            <button
              key={count} type="button" className={`nodrag nopan ${count}`}
              onClick={(e) => { e.stopPropagation(); onCount?.(stage.data.start, count); }}
            >
              {COUNT_NAMES[count]} {was !== undefined && <span className="was">{was} → </span>}{now}
            </button>
          ))}
          {!numbers.length && <i>not reached</i>}
          {step.unchecked && <i title={step.unchecked}>not checkable</i>}
          {before && !old && <i title="No stage of the run before has this text">new</i>}
        </span>
      )}
      <Hint about={stage.title} text={stage.hint} />
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const Mark = () => <div className="mark" />;

const nodeTypes = { stage: StageBox, mark: Mark };

interface Props {
  /** The component, for its counters. */
  id: string;
  stages: StageData[];
  dryRun?: Map<number, StageView>;
  counts?: Map<number, SampleStep>;
  before?: Map<number, SampleStep>;
  onCount: (key: number, count: Count) => void;
  draggable: boolean;
  onSelect: (stage: Stage) => void;
  /** false: the stage cannot go there, the place is not marked. */
  canDrop: (key: number, drop: Drop) => boolean;
  onDrop: (key: number, drop: Drop) => void;
  /** Given for an empty chain, which has no stage to add from. */
  onAdd?: () => void;
}

const key = (id: string) => Number(id.slice(1));

export function StageGraph({ id, stages, dryRun, counts: sample, before, onCount, draggable, onSelect, canDrop, onDrop, onAdd }: Props) {
  const { boxes, initial, edges } = useMemo(() => {
    const { boxes, links } = layoutChain(stages.map(createStage));
    const initial: StageNode[] = boxes.map((b) => ({
      id: b.id, type: 'stage', parentId: b.parentId, position: { x: b.x, y: b.y }, width: b.width, height: b.height,
      data: { stage: b.stage },
    }));
    const edges: Edge[] = links.map((l) => ({
      id: `${l.source}>${l.target}`, source: l.source, target: l.target, markerEnd: { type: MarkerType.ArrowClosed },
    }));
    return { boxes, initial, edges };
  }, [stages]);
  const [nodes, setNodes, onNodesChange] = useNodesState<StageNode>(initial);
  useEffect(() => setNodes(initial), [initial, setNodes]);
  const flow = useRef<ReactFlowInstance<StageNode>>(undefined);

  const target = (event: MouseEvent | TouchEvent | ReactMouseEvent, id: string) => {
    const at = 'changedTouches' in event ? event.changedTouches[0] : event;
    const point = flow.current!.screenToFlowPosition({ x: at.clientX, y: at.clientY });
    const drop = dropTarget(boxes, id, point);
    return drop && canDrop(key(id), drop) ? drop : undefined;
  };
  const mark = (drop: Drop | undefined) =>
    setNodes((all) => {
      const rest = all.filter((n) => n.type !== 'mark');
      if (!drop) return rest;
      const { x, y, width } = drop.mark;
      return [...rest, {
        id: 'mark', type: 'mark', position: { x, y: y - 2 }, width, height: 4, zIndex: 10_000, data: {},
        draggable: false, selectable: false,
      }];
    });

  const { now } = useMetrics();
  const dropped = now && (now.reasons?.[id] ?? {});
  const counted = useMemo(() => dropsByReason(stages.map(createStage)), [stages]);
  const reasons = Object.entries(dropped ?? {}).filter(([, n]) => n > 0).sort(([, a], [, b]) => b - a);

  // A chain is tall: start readable at its top instead of fitting all of it into the window.
  return (
    <Drops.Provider value={{ lines: dropped, stages: counted }}>
    <DryRuns.Provider value={dryRun}>
    <Sample.Provider value={{ counts: sample, before, onCount }}>
    <ReactFlow
      nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onInit={(i) => (flow.current = i)}
      defaultViewport={{ x: 40, y: 30, zoom: 0.9 }} minZoom={0.1}
      nodesDraggable={draggable} nodesConnectable={false} panOnScroll nodeDragThreshold={5}
      onNodeClick={(_, node) => node.data.stage && onSelect(node.data.stage)}
      onNodeDrag={(event, node) => mark(target(event, node.id))}
      onNodeDragStop={(event, node) => {
        const drop = target(event, node.id);
        // Back to the layout; a change of the stages lays them out anew.
        setNodes(initial);
        if (drop) onDrop(key(node.id), drop);
      }}
    >
      {reasons.length > 0 && (
        <Panel position="bottom-left" className="reasons">
          <b>Dropped lines since the start of Alloy</b>
          <dl>
            {reasons.map(([reason, n]) => <div key={reason}><dt>{reason}</dt><dd>{n.toLocaleString('en-US')}</dd></div>)}
          </dl>
        </Panel>
      )}
      {onAdd && <Panel position="top-left"><ActionButton control={BUTTONS.addStage} onClick={onAdd} /></Panel>}
    </ReactFlow>
    </Sample.Provider>
    </DryRuns.Provider>
    </Drops.Provider>
  );
}
