// Add, delete and reorder the ordered child blocks of one component: the stages of a loki.process or the rules of a relabel
// component. Operations only change a tree of items; the new file is assembled from the original lines and the final tree, so a
// change that is taken back gives the original bytes. Blocks are handled as whole lines.
import type { ComponentData, NodeData } from './api.ts';
import { originOf } from './draft.ts';
import type { Added } from './draft.ts';
import { blank, indentOf, indentUnit } from './lines.ts';

/** What differs between the chains: where the blocks are and whether they nest. */
export interface ChainKind {
  /** What a block is called in messages. */
  noun: string;
  /** Whether a block can be copied: its text alone must show what it is. */
  copies: boolean;
  /** The chain of the component itself. */
  of: (component: ComponentData) => NodeData[];
  /** The nested chain of a saved block. */
  children: (data: NodeData) => NodeData[];
  /** Whether blocks can be put into this one. */
  holds: (data: NodeData) => boolean;
  /** A saved block with its chain as shown. */
  saved: (data: NodeData, children: NodeData[]) => NodeData;
  /** What an added block looks like until it is saved. */
  added: (added: Added, key: number) => NodeData;
  /** What an offered nested block which the file does not have looks like. */
  offered?: (name: string, key: number, children: NodeData[]) => NodeData;
}

/** Where an item that is not at its original place sticks: behind the block before it or in front of the one after it. */
export type Side = 'before' | 'after';

export interface Item {
  /** The byte offset of a saved block, a negative number for an added one. */
  key: number;
  /** A saved block. */
  data?: NodeData;
  /** An added block. */
  added?: Added;
  /** A slot of a stage.use which the file does not have: it is written once it holds stages. */
  slot?: string;
  moved?: boolean;
  side: Side;
  children: Item[];
}

/** `parent` is the key of a stage.match, null for the chain of the component itself; `index` does not count a moved item. */
export interface Place {
  parent: number | null;
  index: number;
  side: Side;
}

export type Result = { tree: Item[]; key: number } | { reason: string };

const ONE_LINE = 'The closing brace of the empty block is not on a line of its own.';
const NOT_SAVED = 'Save the new stage.match before putting stages into it.';

interface Block {
  /** First and last line of the block, comment included. */
  first: number;
  last: number;
  /** The line of the opening and of the closing brace. */
  open: number;
  close: number;
  closeAlone: boolean;
  items: Item[];
}

interface Saved extends Block {
  /** Nothing else shares a line with the stage. */
  whole: boolean;
  depth: number;
  multiline: boolean;
  indent: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

/** Without the offered slots that nothing was put into. */
const written = (items: Item[]) => items.filter((item) => item.slot === undefined || item.children.length);

/** The indexes of the lines of `text` that begin inside a raw (backtick) string: their bytes are part of a value. */
export function rawStringLines(text: string): Set<number> {
  const inside = new Set<number>();
  let line = 0;
  // The text that ends the current string or comment.
  let until = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') {
      line++;
      if (until === '`') inside.add(line);
      if (until === '\n') until = '';
    } else if (until) {
      if (until === '"' && c === '\\') i++;
      else if (text.startsWith(until, i)) {
        i += until.length - 1;
        until = '';
      }
    } else if (c === '"' || c === '`') until = c;
    else if (text.startsWith('//', i)) until = '\n';
    else if (text.startsWith('/*', i)) {
      until = '*/';
      i++;
    }
  }
  return inside;
}

/** The lines of an added stage, without indentation and line ends. */
function addedLines({ comment, code }: Added): string[] {
  const own = comment.replace(/\n+$/, '');
  const lines = own ? own.split('\n').map((l) => (l ? `// ${l}` : '//')) : [];
  return [...lines, ...code.replace(/\s+$/, '').split('\n')];
}

function reindent(lines: string[], from: string, to: string): string[] {
  if (from === to) return lines;
  const inside = rawStringLines(lines.join(''));
  return lines.map((l, i) => (!inside.has(i) && !blank(l) && l.startsWith(from) ? to + l.slice(from.length) : l));
}

/** Which items of `now` stay where they are (a longest common order, moved items give way) and where the others go. */
function arrange(original: Item[], now: Item[]) {
  const at = new Map(original.map((item, i) => [item.key, i]));
  // The heaviest increasing run of original positions.
  const total: number[] = [];
  const previous: number[] = [];
  let best = -1;
  now.forEach((item, i) => {
    const position = at.get(item.key);
    if (position === undefined) return;
    const weight = item.moved ? 1 : original.length + 1;
    total[i] = weight;
    previous[i] = -1;
    for (let j = 0; j < i; j++) {
      if (total[j] !== undefined && at.get(now[j].key)! < position && total[j] + weight > total[i]) {
        total[i] = total[j] + weight;
        previous[i] = j;
      }
    }
    if (best < 0 || total[i] > total[best]) best = i;
  });
  const kept = new Set<number>();
  for (let i = best; i >= 0; i = previous[i]) kept.add(now[i].key);

  const before = new Map<number, Item[]>();
  const after = new Map<number, Item[]>();
  let loose: Item[] = [];
  let run: Item[] = [];
  let left: number | undefined;
  const flush = (right: number | undefined) => {
    if (!run.length) return;
    if (left === undefined && right === undefined) loose = run;
    else {
      let split = run.findIndex((item) => item.side === 'before');
      if (split < 0) split = run.length;
      if (left === undefined) split = 0;
      if (right === undefined) split = run.length;
      if (split) after.set(left!, run.slice(0, split));
      if (split < run.length) before.set(right!, run.slice(split));
    }
    run = [];
  };
  for (const item of now) {
    if (kept.has(item.key)) {
      flush(item.key);
      left = item.key;
    } else run.push(item);
  }
  flush(undefined);
  return { kept, before, after, loose };
}

function findItem(tree: Item[], key: number): Item | undefined {
  for (const item of tree) {
    const found = item.key === key ? item : findItem(item.children, key);
    if (found) return found;
  }
  return undefined;
}

export interface Position {
  item: Item;
  parent: number | null;
  index: number;
  siblings: Item[];
}

export function locate(tree: Item[], key: number, parent: number | null = null): Position | undefined {
  for (const [index, item] of tree.entries()) {
    if (item.key === key) return { item, parent, index, siblings: tree };
    const found = locate(item.children, key, item.key);
    if (found) return found;
  }
  return undefined;
}

/** Where `dragged` goes when it is dropped on the upper or lower half of `over`; undefined: nowhere. */
export function placeBeside(tree: Item[], dragged: number, over: number, lower: boolean): Place | undefined {
  const found = locate(tree, over);
  if (!found || dragged === over) return undefined;
  const index = found.siblings.filter((i) => i.key !== dragged).findIndex((i) => i.key === over);
  return { parent: found.parent, index: index + (lower ? 1 : 0), side: lower ? 'after' : 'before' };
}

/** The tree with the chain of `parent` replaced. */
function withChain(tree: Item[], parent: number | null, change: (chain: Item[]) => Item[]): Item[] {
  if (parent === null) return change(tree);
  return tree.map((item) => ({
    ...item,
    children: item.key === parent ? change(item.children) : withChain(item.children, parent, change),
  }));
}

const insert = (chain: Item[], index: number, item: Item) => [...chain.slice(0, index), item, ...chain.slice(index)];

export type Chain = ReturnType<typeof openChain>;

/** `offered`: the names of the nested blocks a block can have, also those it does not have yet. */
export function openChain(source: string, component: ComponentData, kind: ChainKind,
  offered: (data: NodeData) => readonly string[] = () => []) {
  const shared = `Something else shares a line with the ${kind.noun}.`;
  const multiline = `A ${kind.noun} with a multi-line string cannot move to another level.`;
  const bytes = encoder.encode(source);
  const lines = source.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const starts = [0];
  bytes.forEach((b, i) => {
    if (b === 10) starts.push(i + 1);
  });
  const lineOf = (offset: number) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (starts[mid] <= offset) low = mid;
      else high = mid - 1;
    }
    return low;
  };
  const text = (from: number, to?: number) => decoder.decode(bytes.subarray(from, to));

  const unit = indentUnit(lines);

  const saved = new Map<number, Saved>();
  let lastKey = 0;

  const block = (start: number, end: number, commentStart: number, items: Item[]): Block => {
    const open = lineOf(start);
    const close = lineOf(end - 1);
    return {
      first: lineOf(commentStart), last: close, open, close, items,
      closeAlone: close > open && blank(text(starts[close], end - 1)),
    };
  };

  const read = (chain: NodeData[], depth: number): Item[] => chain.map((data) => {
    const items = read(kind.children(data), depth + 1);
    const own = block(data.start, data.end, data.commentStart, items);
    const newline = bytes.indexOf(10, data.end);
    const before = text(starts[own.open], data.start);
    const behind = text(data.end, newline < 0 ? bytes.length : newline);
    saved.set(data.start, {
      ...own,
      whole: /^[ \t]*$/.test(before) && /^[ \t]*(\/\/.*)?\r?$/.test(behind),
      depth,
      multiline: rawStringLines(data.raw).size > 0,
      indent: indentOf(lines[own.open]),
    });
    const has = new Set(kind.children(data).map((child) => (child as { label?: string }).label));
    const free: Item[] = offered(data).filter((name) => !has.has(name))
      .map((slot) => ({ key: --lastKey, slot, side: 'after', children: [] }));
    return { key: data.start, data, side: 'after', children: [...items, ...free] };
  });

  const tree = read(kind.of(component), 0);
  const root = block(component.start, component.end, component.commentStart, tree);

  const chainIndent = (owner: Block): string => {
    const first = owner.items.map((i) => saved.get(i.key)!).find((s) => s.whole);
    return first ? first.indent : indentOf(lines[owner.close]) + unit;
  };

  /** Why the tree cannot be written by whole lines; undefined if it can. */
  const problem = (owner: Block, all: Item[], depth: number): string | undefined => {
    const now = written(all);
    const { kept, before, after, loose } = arrange(owner.items, now);
    if (owner.items.some((i) => !kept.has(i.key) && !saved.get(i.key)!.whole)) return shared;
    if ([...before.keys(), ...after.keys()].some((key) => !saved.get(key)!.whole)) return shared;
    if (!owner.items.length && loose.length && !owner.closeAlone) return ONE_LINE;
    for (const item of now) {
      const stage = saved.get(item.key);
      if (!stage) continue;
      if (stage.multiline && stage.depth !== depth) return multiline;
      const reason = problem(stage, item.children, depth + 1);
      if (reason) return reason;
      if (!stage.whole && changed(stage, item.children)) return shared;
    }
    return undefined;
  };

  const changed = (owner: Block, all: Item[]): boolean => {
    const now = written(all);
    return now.length !== owner.items.length ||
      now.some((item, i) => item.key !== owner.items[i].key || (!!item.data && changed(saved.get(item.key)!, item.children)));
  };

  /** The lines of a block with its chain as `now`. */
  const assemble = (owner: Block, all: Item[]): string[] => {
    const now = written(all);
    if (!changed(owner, now)) return lines.slice(owner.first, owner.last + 1);
    const { kept, before, after, loose } = arrange(owner.items, now);
    const indent = chainIndent(owner);
    // Blocks are separated by blank lines if any two neighbours of the original chain are.
    const spaced = owner.items.some((item, i) => {
      const next = owner.items[i + 1];
      return next !== undefined && lines.slice(saved.get(item.key)!.last + 1, saved.get(next.key)!.first).some(blank);
    });
    const gap = spaced ? [eol] : [];

    const emit = (item: Item, at = indent): string[] => {
      const stage = saved.get(item.key);
      if (stage) return reindent(assemble(stage, item.children), stage.indent, at);
      if (item.slot !== undefined) {
        const inner = item.children.flatMap((child, i) => [...(i ? gap : []), ...emit(child, at + unit)]);
        return [`${at}slot ${JSON.stringify(item.slot)} {${eol}`, ...inner, `${at}}${eol}`];
      }
      const own = addedLines(item.added!);
      const inside = rawStringLines(own.join('\n'));
      return own.map((l, i) => (l && !inside.has(i) ? at + l : l) + eol);
    };
    const joined = (items: Item[]) => items.flatMap((item, i) => [...(i ? gap : []), ...emit(item)]);

    // null marks the place of removed lines.
    const out: (string | null)[] = [];
    let cursor = owner.first;
    const copy = (to: number) => {
      out.push(...lines.slice(cursor, to));
      cursor = Math.max(cursor, to);
    };
    let pending = loose;
    const current = new Map(now.map((item) => [item.key, item]));
    for (const item of owner.items) {
      const stage = saved.get(item.key)!;
      // A block on a shared line never changes: it is copied with the text around it.
      if (!stage.whole) continue;
      copy(stage.first);
      if (kept.has(item.key)) {
        out.push(...(before.get(item.key) ?? []).flatMap((i) => [...emit(i), ...gap]));
        out.push(...emit(current.get(item.key)!));
        out.push(...(after.get(item.key) ?? []).flatMap((i) => [...gap, ...emit(i)]));
      } else {
        out.push(...joined(pending), null);
        pending = [];
      }
      cursor = stage.last + 1;
    }
    if (pending.length) {
      copy(owner.close);
      out.push(...joined(pending));
    }
    copy(owner.last + 1);
    return tidy(out);
  };

  /** Removes one blank line where a removal left two, or one next to a brace. */
  const tidy = (out: (string | null)[]): string[] => {
    for (let mark = out.indexOf(null); mark >= 0; mark = out.indexOf(null)) {
      out.splice(mark, 1);
      let p = mark - 1;
      while (p >= 0 && out[p] === null) p--;
      let n = mark;
      while (n < out.length && out[n] === null) n++;
      const previous = out[p] ?? '';
      const next = out[n] ?? '';
      if (p < 0 || n >= out.length) continue;
      if (blank(next) && (blank(previous) || previous.trimEnd().endsWith('{'))) out.splice(n, 1);
      else if (blank(previous) && next.trimStart().startsWith('}')) out.splice(p, 1);
    }
    return out as string[];
  };

  const build = (now: Item[]): string =>
    [...lines.slice(0, root.first), ...assemble(root, now), ...lines.slice(root.last + 1)].join('');

  const checked = (next: Item[], key: number): Result => {
    const reason = problem(root, next, 0);
    return reason ? { reason } : { tree: next, key };
  };

  const intoNew = (now: Item[], parent: number | null) => {
    const found = parent === null ? undefined : findItem(now, parent);
    return parent !== null && !found?.data && found?.slot === undefined;
  };

  /** The blocks as shown: saved ones as parsed, added ones with what their text tells. */
  const blocks = (now: Item[]): NodeData[] =>
    now.map((item) => {
      if (item.data) return kind.saved(item.data, blocks(item.children));
      return item.slot === undefined ? kind.added(item.added!, item.key) : kind.offered!(item.slot, item.key, blocks(item.children));
    });

  const add = (now: Item[], place: Place, added: Added): Result => {
    if (intoNew(now, place.parent)) return { reason: NOT_SAVED };
    const item: Item = { key: --lastKey, added, side: place.side, children: [] };
    return checked(withChain(now, place.parent, (chain) => insert(chain, place.index, item)), item.key);
  };

  return {
    kind,
    tree,
    build,
    blocks,
    /** The indent step of the file. */
    unit,
    add,
    /** A block as it would be saved, without its indentation and the comment above it. */
    text(now: Item[], key: number): string {
      const { item } = locate(now, key)!;
      if (item.added) return item.added.code;
      const stage = saved.get(key)!;
      if (!stage.whole) return item.data!.raw.replace(/\r\n/g, '\n');
      const own = assemble(stage, item.children).slice(stage.open - stage.first);
      return reindent(own, stage.indent, '').join('').trimStart().replace(/\r\n/g, '\n').trimEnd();
    },
    /** `by` in the place of a block. */
    replace(now: Item[], key: number, by: Added[]): Result {
      const { parent, index } = locate(now, key)!;
      const items: Item[] = by.map((added) => ({ key: --lastKey, added, side: 'after', children: [] }));
      return checked(withChain(now, parent, (chain) => [...chain.slice(0, index), ...items, ...chain.slice(index + 1)]),
        items[0]?.key ?? key);
    },
    /** The same block once more, behind the original. */
    copy(now: Item[], key: number): Result {
      const { item, parent, index } = locate(now, key)!;
      const added = item.added ?? (() => {
        const origin = originOf(source, item.data!);
        return { comment: item.data!.comment, code: origin.code, args: origin.args, origin };
      })();
      return add(now, { parent, index: index + 1, side: 'after' }, added);
    },
    remove(now: Item[], key: number): Result {
      const { parent } = locate(now, key)!;
      return checked(withChain(now, parent, (chain) => chain.filter((i) => i.key !== key)), key);
    },
    move(now: Item[], key: number, place: Place): Result {
      const from = locate(now, key)!;
      if (place.parent === key || (place.parent !== null && findItem(from.item.children, place.parent))) {
        return { reason: `A ${kind.noun} cannot be moved into itself.` };
      }
      if (intoNew(now, place.parent)) return { reason: NOT_SAVED };
      if (place.parent === from.parent && place.index === from.index) return { tree: now, key };
      const item: Item = { ...from.item, moved: true, side: place.side };
      const without = withChain(now, from.parent, (chain) => chain.filter((i) => i.key !== key));
      return checked(withChain(without, place.parent, (chain) => insert(chain, place.index, item)), key);
    },
    /** The new text of an added block. */
    edit(now: Item[], key: number, added: Added): Result {
      const { parent } = locate(now, key)!;
      return checked(withChain(now, parent, (chain) => chain.map((i) => (i.key === key ? { ...i, added } : i))), key);
    },
  };
}
