// Layout of a stage chain: top to bottom in the order of execution, a stage with children is a frame around its own chain.
import type { Stage } from './stage.ts';

export const LEAF_HEIGHT = 76;
export const LEAF_WIDTH = 440;
export const PADDING = 20;
export const GAP = 32;

export interface Box {
  id: string;
  parentId?: string;
  /** Relative to the parent frame. */
  x: number;
  y: number;
  width: number;
  height: number;
  stage: Stage;
}

export interface Link {
  source: string;
  target: string;
}

function depth(stages: Stage[]): number {
  return Math.max(0, ...stages.map((s) => (s.children.length ? 1 + depth(s.children) : 0)));
}

/** Parents come before their children; `links` join consecutive stages of one chain. */
export function layoutChain(stages: Stage[]): { boxes: Box[]; links: Link[] } {
  const boxes: Box[] = [];
  const links: Link[] = [];

  function place(chain: Stage[], x: number, top: number, width: number, parentId?: string): number {
    let y = top;
    let previous: string | undefined;
    for (const stage of chain) {
      const id = `s${stage.data.start}`;
      const box: Box = { id, parentId, x, y, width, height: LEAF_HEIGHT, stage };
      boxes.push(box);
      if (previous) links.push({ source: previous, target: id });
      previous = id;
      if (stage.children.length) {
        const end = place(stage.children, PADDING, LEAF_HEIGHT + PADDING / 2, width - 2 * PADDING, id);
        box.height = end + PADDING;
      }
      y += box.height + GAP;
    }
    return chain.length ? y - GAP : top;
  }

  place(stages, 0, 0, LEAF_WIDTH + 2 * PADDING * depth(stages));
  return { boxes, links };
}

export interface Drop {
  /** The id of the frame whose chain takes the stage; undefined: the outer chain. */
  parentId?: string;
  /** The place in that chain, not counting the dragged box. */
  index: number;
  side: 'before' | 'after';
  /** Where to draw the mark, in absolute coordinates. */
  mark: { x: number; y: number; width: number };
}

/** Where a box dragged to `point` would land; undefined: nowhere. */
export function dropTarget(boxes: Box[], dragged: string, point: { x: number; y: number }): Drop | undefined {
  const rects = new Map<string, { x: number; y: number }>();
  const hidden = new Set([dragged]);
  // Parents come before their children.
  for (const b of boxes) {
    const parent = b.parentId ? rects.get(b.parentId)! : { x: 0, y: 0 };
    rects.set(b.id, { x: parent.x + b.x, y: parent.y + b.y });
    if (b.parentId && hidden.has(b.parentId)) hidden.add(b.id);
  }
  const top = (b: Box) => rects.get(b.id)!.y;
  const within = (x: number, width: number, from: number, to: number) =>
    point.x >= x && point.x <= x + width && point.y >= from && point.y <= to;

  // The deepest frame under the point: the last one in the list.
  const frame = boxes.filter((b) => {
    if (b.stage.data.type !== 'match' || hidden.has(b.id)) return false;
    const { x } = rects.get(b.id)!;
    // An empty match has no body: its middle half stands for it.
    return b.stage.children.length
      ? within(x, b.width, top(b) + LEAF_HEIGHT, top(b) + b.height - PADDING / 2)
      : within(x, b.width, top(b) + b.height / 4, top(b) + (b.height * 3) / 4);
  }).at(-1);

  const chain = boxes.filter((b) => b.parentId === frame?.id && b.id !== dragged);
  if (!frame) {
    const all = boxes.filter((b) => !b.parentId);
    const width = Math.max(0, ...all.map((b) => b.width));
    const bottom = Math.max(0, ...all.map((b) => b.y + b.height));
    if (!within(0, width, -GAP, bottom + GAP)) return undefined;
  }
  const found = chain.findIndex((b) => point.y < top(b) + b.height / 2);
  const index = found < 0 ? chain.length : found;
  const next = chain[index];
  const previous = chain[index - 1];
  const side = next && (!previous || point.y >= top(next)) ? 'before' : previous ? 'after' : 'before';
  const x = frame ? rects.get(frame.id)!.x + PADDING : 0;
  const width = frame ? frame.width - 2 * PADDING : Math.max(0, ...boxes.filter((b) => !b.parentId).map((b) => b.width));
  const y = next ? top(next) - GAP / 2
    : previous ? top(previous) + previous.height + GAP / 4
    : frame ? top(frame) + frame.height - PADDING / 2 : 0;
  return { parentId: frame?.id, index, side, mark: { x, y, width } };
}
