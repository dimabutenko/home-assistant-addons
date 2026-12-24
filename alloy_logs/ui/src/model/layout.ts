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
