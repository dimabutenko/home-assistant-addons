// Making a reusable block from stages: finding the places of a loki.process which are like the selected ones, what differs
// between them, the definition with its parameters and slots, and the text of every place.
import type { StageData } from './api.ts';
import { rawStringLines } from './chain.ts';
import { stringLiteral } from './fields.ts';
import { indentOf } from './lines.ts';
import { ByteText, decode } from './splice.ts';

// The structure of a text of stages: enough to compare two of them, comments and layout aside, and to edit a definition.

interface Token {
  text: string;
  start: number;
  end: number;
  /** A line ends before it. */
  line: boolean;
}

export interface Literal {
  /** The same for two ways to write one value. */
  value: string;
  start: number;
  end: number;
}

interface Attribute {
  name: string;
  /** The value with its literals left out. */
  shape: string;
  literals: Literal[];
}

export interface Node {
  name: string;
  label: string;
  attrs: Attribute[];
  /** The nested blocks which are no stages. */
  blocks: Node[];
  stages: Node[];
  /** Where the comment above begins, where the block does, its closing brace and its end. */
  lead: number;
  start: number;
  close: number;
  end: number;
}

const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|`[^`]*`)|([A-Za-z_][\w.]*|\d[\w.+]*)|(==|!=|<=|>=|&&|\|\||\S)|(\n)/g;

function tokens(text: string): { list: Token[]; comments: Token[] } {
  const list: Token[] = [];
  const comments: Token[] = [];
  let line = false;
  for (const m of text.matchAll(TOKEN)) {
    const token = { text: m[0], start: m.index, end: m.index + m[0].length, line };
    if (m[5]) line = true;
    else if (m[1]) comments.push(token);
    else {
      list.push(token);
      line = false;
    }
  }
  return { list, comments };
}

const isString = (text: string) => text[0] === '"' || text[0] === '`';

/** The blocks of a text of stages, the body of a loki.process or a stage. */
export function parse(text: string): Node[] {
  const { list, comments } = tokens(text);
  let at = 0;

  const attribute = (name: string): Attribute => {
    const attr: Attribute = { name, shape: '', literals: [] };
    const shape: string[] = [];
    let depth = 0;
    for (; at < list.length; at++) {
      const { text: token, start, end, line } = list[at];
      // A value ends with its line, unless a bracket is open.
      if (!depth && shape.length && (line || token === '}')) break;
      if ('{[('.includes(token)) depth++;
      else if ('}])'.includes(token)) depth--;
      // A comma before the closing bracket says nothing.
      if (token === ',' && /^[}\])]$/.test(list[at + 1]?.text ?? '')) continue;
      const negative = token === '-' && /^\d/.test(list[at + 1]?.text ?? '') && /^[=[({,]$/.test(list[at - 1].text);
      const last = negative ? list[++at] : list[at];
      const source = negative ? `-${last.text}` : token;
      if (isString(source) || /^-?\d/.test(source) || source === 'true' || source === 'false') {
        const value = isString(source) ? JSON.stringify(stringLiteral(source) ?? source) : source;
        attr.literals.push({ value, start, end: negative ? last.end : end });
        shape.push('?');
      } else shape.push(source);
    }
    attr.shape = shape.join(' ');
    return attr;
  };

  const body = (from: number): { attrs: Attribute[]; blocks: Node[]; stages: Node[] } => {
    const attrs: Attribute[] = [];
    const blocks: Node[] = [];
    const stages: Node[] = [];
    let previous = from;
    while (at < list.length && list[at].text !== '}') {
      const name = list[at];
      at++;
      if (list[at]?.text === '=') {
        at++;
        attrs.push(attribute(name.text));
        previous = list[at - 1].end;
        continue;
      }
      let label = '';
      if (list[at] && isString(list[at].text)) label = stringLiteral(list[at++].text) ?? '';
      if (list[at]?.text !== '{') continue;
      const open = list[at++].end;
      const inner = body(open);
      const brace = list[at++];
      const comment = comments.find((c) => c.start >= previous && c.start < name.start
        && !/\S/.test(text.slice(text.lastIndexOf('\n', c.start) + 1, c.start)));
      const node: Node = {
        name: name.text, label, ...inner, lead: comment?.start ?? name.start, start: name.start,
        close: brace?.start ?? text.length, end: brace?.end ?? text.length,
      };
      (name.text.startsWith('stage.') ? stages : blocks).push(node);
      previous = node.end;
    }
    return { attrs: attrs.sort((a, b) => a.name.localeCompare(b.name)), blocks, stages };
  };

  return body(0).stages;
}

const comments = (text: string) => tokens(text).comments.map((c) => c.text);

/** The first difference of two lists of stages, comments and layout aside; undefined if they are equal. */
export function firstDifference(here: readonly Node[], block: readonly Node[], path = ''): string | undefined {
  for (let i = 0; i < Math.max(here.length, block.length); i++) {
    const at = `${path}${i + 1}`;
    const a = here[i];
    const b = block[i];
    if (!a) return `stage ${at}: the block has ${b.name} which is not here`;
    if (!b) return `stage ${at}: ${a.name} is not in the block`;
    const found = nodeDifference(a, b, at);
    if (found) return found;
  }
  return undefined;
}

function nodeDifference(a: Node, b: Node, at: string): string | undefined {
  const where = `stage ${at} (${a.name})`;
  if (a.name !== b.name || a.label !== b.label) return `stage ${at}: ${a.name} here, ${b.name} in the block`;
  const written = (attr: Attribute) => {
    let next = 0;
    return attr.shape.replace(/\?/g, () => attr.literals[next++].value);
  };
  for (const name of new Set([...a.attrs, ...b.attrs].map((x) => x.name))) {
    const one = a.attrs.find((x) => x.name === name);
    const other = b.attrs.find((x) => x.name === name);
    if (!one) return `${where}: ${name} is only in the block`;
    if (!other) return `${where}: ${name} is only here`;
    if (written(one) !== written(other)) return `${where}: ${name} is ${written(one)} here, ${written(other)} in the block`;
  }
  if (a.blocks.length !== b.blocks.length) return `${where}: the nested blocks differ`;
  for (let i = 0; i < a.blocks.length; i++) {
    const found = nodeDifference(a.blocks[i], b.blocks[i], at);
    if (found) return found;
  }
  return firstDifference(a.stages, b.stages, `${at}.`);
}

// Which stages are alike: the same type and attributes, only literal values may differ.

interface Pair {
  sample: Node;
  other: Node;
  inner: Pair[];
  score: number;
}

/** 0 if the two cannot be one stage of a definition. */
function alike(a: Node, b: Node): Pair | undefined {
  if (a.name !== b.name || a.label !== b.label || a.name === 'stage.use') return undefined;
  if (a.attrs.length !== b.attrs.length || a.blocks.length !== b.blocks.length) return undefined;
  if (a.attrs.some((x, i) => x.name !== b.attrs[i].name || x.shape !== b.attrs[i].shape)) return undefined;
  const nested = a.blocks.map((block, i) => alike(block, b.blocks[i]));
  if (nested.some((pair) => !pair)) return undefined;
  const inner = align(a.stages, b.stages);
  if (inner.length * 2 < a.stages.length) return undefined;
  const values = (node: Node) => node.attrs.flatMap((x) => x.literals.map((l) => l.value));
  const theirs = values(b);
  const equal = values(a).filter((value, i) => value === theirs[i]).length;
  // Of two stages of one type the one with the same values is taken.
  const score = 1 + equal / (theirs.length + 1) + [...inner, ...(nested as Pair[])].reduce((sum, p) => sum + p.score, 0);
  return { sample: a, other: b, inner, score };
}

/** The pairs of the two lists with the largest score, in order. */
function align(sample: readonly Node[], other: readonly Node[]): Pair[] {
  const pairs = sample.map((a) => other.map((b) => alike(a, b)));
  const best = Array.from({ length: sample.length + 1 }, () => new Array<number>(other.length + 1).fill(0));
  for (let i = sample.length - 1; i >= 0; i--) {
    for (let j = other.length - 1; j >= 0; j--) {
      const pair = pairs[i][j];
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], pair ? pair.score + best[i + 1][j + 1] : 0);
    }
  }
  const out: Pair[] = [];
  for (let i = 0, j = 0; i < sample.length && j < other.length;) {
    const pair = pairs[i][j];
    if (pair && best[i][j] === pair.score + best[i + 1][j + 1]) {
      out.push(pair);
      i++;
      j++;
    } else if (best[i][j] === best[i + 1][j]) i++;
    else j++;
  }
  return out;
}

// The places of a component.

/** Consecutive sibling stages of the component which the block can stand for. */
export interface Place {
  /** Positions in the file, as the backend gives them: in bytes. */
  start: number;
  end: number;
  line: number;
  /** The text of the stages, `start` to `end`. */
  text: string;
  /** The indentation of the first stage. */
  indent: string;
  /** The stages of `text`. */
  nodes: Node[];
  /** Which node stands for which node of the sample. */
  found: Map<Node, Node>;
}

/** The lists of sibling stages of a component, those inside a stage.match included. */
function lists(stages: readonly StageData[]): StageData[][] {
  return [stages as StageData[], ...stages.flatMap((s) => (s.stages.length ? lists(s.stages) : []))].filter((l) => l.length);
}

const indented = (raw: string) => indentOf(raw.slice(raw.lastIndexOf('\n') + 1));

/** `raw` without the indentation of its closing line; lines inside a raw string stay. */
export function dedent(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const indent = indented(lines.join('\n'));
  let quoted = false;
  return lines.map((line, i) => {
    const out = i && !quoted && line.startsWith(indent) ? line.slice(indent.length) : line;
    if (line.replace(/"(?:\\.|[^"\\])*"/g, '').split('`').length % 2 === 0) quoted = !quoted;
    return out;
  }).join('\n');
}

/** `source`: the text between two byte positions of the file. */
function placeOf(siblings: readonly StageData[], source: (from: number, to: number) => string): Place {
  const first = siblings[0];
  const end = siblings.at(-1)!.end;
  const text = source(first.start, end);
  return { start: first.start, end, line: first.line, text, indent: indented(first.raw), nodes: parse(text), found: new Map() };
}

function matched(pairs: readonly Pair[], found: Map<Node, Node>): Map<Node, Node> {
  for (const pair of pairs) {
    found.set(pair.sample, pair.other);
    matched(pair.inner, found);
  }
  return found;
}

export interface Found {
  /** The stages of the sample. */
  sample: Place;
  /** The sample first, then the others in the order of the file. */
  places: Place[];
}

/**
 * The places like the selected stages. `selected`: the start positions of consecutive siblings.
 */
export function findPlaces(stages: readonly StageData[], selected: readonly number[],
  source: (from: number, to: number) => string): Found {
  const all = lists(stages);
  const list = all.find((l) => l.some((s) => s.start === selected[0]))!;
  const from = list.findIndex((s) => s.start === selected[0]);
  const chosen = list.slice(from, from + selected.length);
  const sample = placeOf(chosen, source);
  sample.found = matched(align(sample.nodes, sample.nodes), new Map());

  const n = chosen.length;
  // Own stages may stand between those of the sample.
  const width = n === 1 ? 1 : 2 * n + 2;
  const candidates: { place: Place; score: number }[] = [];
  for (const siblings of all) {
    for (let i = 0; i < siblings.length; i++) {
      if (siblings[i].type === 'use') continue;
      let window = siblings.slice(i, i + width);
      // A place cannot hold another block.
      const use = window.findIndex((s) => s.type === 'use');
      if (use >= 0) window = window.slice(0, use);
      const nodes = window.map((s) => parse(s.raw)[0]);
      const pairs = align(sample.nodes, nodes);
      if (!pairs.length || pairs[0].other !== nodes[0] || pairs.length * 2 < n) continue;
      const place = placeOf(window.slice(0, nodes.indexOf(pairs.at(-1)!.other) + 1), source);
      const own = align(sample.nodes, place.nodes);
      place.found = matched(own, new Map());
      candidates.push({ place, score: own.reduce((sum, p) => sum + p.score, 0) });
    }
  }
  const taken = [sample];
  // The best first; of equal ones the shorter, then the earlier.
  candidates.sort((a, b) => b.score - a.score || a.place.nodes.length - b.place.nodes.length || a.place.start - b.place.start);
  for (const { place } of candidates) {
    if (taken.every((t) => place.end <= t.start || place.start >= t.end)) taken.push(place);
  }
  return { sample, places: [sample, ...taken.slice(1).sort((a, b) => a.start - b.start)] };
}

// The definition.

/** The nodes of the sample with their nested ones. */
const walk = (nodes: readonly Node[]): Node[] => nodes.flatMap((node) => [node, ...walk([...node.blocks, ...node.stages])]);

/** A position between stages of the sample where a place has stages of its own. */
export interface Gap {
  id: string;
  /** The stage.match of the sample which holds them; undefined: the top. */
  parent?: Node;
  /** Before which of its stages. */
  index: number;
  /** The default name of a slot there. */
  name: string;
}

/** The own stages of a place, by gap. */
function ownStages(sample: Place, place: Place): Map<string, { gap: Gap; nodes: Node[] }> {
  const out = new Map<string, { gap: Gap; nodes: Node[] }>();
  const order = walk(sample.nodes);
  const compare = (mine: readonly Node[], theirs: readonly Node[], parent?: Node) => {
    const taken = new Map<Node, number>(mine.flatMap((node, i) => {
      const other = place.found.get(node);
      return other ? [[other, i] as const] : [];
    }));
    let index = 0;
    for (const node of theirs) {
      const at = taken.get(node);
      if (at !== undefined) {
        index = at + 1;
        compare(mine[at].stages, node.stages, mine[at]);
        continue;
      }
      const id = `${parent ? order.indexOf(parent) : ''}:${index}`;
      const beside = index ? mine[index - 1] : mine[0];
      const name = beside ? `${index ? 'after' : 'before'}_${beside.name.slice(6)}` : 'own';
      const entry = out.get(id) ?? { gap: { id, parent, index, name }, nodes: [] };
      entry.nodes.push(node);
      out.set(id, entry);
    }
  };
  compare(sample.nodes, place.nodes);
  return out;
}

/** A value which differs between the places, or the switch of a stage which some lack. */
export interface Param {
  /** The same while the choice of places changes. */
  id: string;
  /** The default name. */
  name: string;
  switch: boolean;
  /** false: the value of the sample stays in the definition. */
  taken: boolean;
  /** true: every stage which has it has its `// if:`. */
  optional: boolean;
  /** The values as written, by place; absent: the place has none. */
  values: (string | undefined)[];
  /** The stages of the sample which get its `// if:` line. */
  guarded: Node[];
}

interface Position {
  node: Node;
  literal: Literal;
  key: string;
}

export interface Proposal {
  params: (Param & { positions: Position[] })[];
  gaps: Gap[];
}

export interface Choice {
  /** By id of a parameter; absent: the default name. */
  name?: string;
  label?: string;
  /** false: the value of the sample stays in the definition. */
  take?: boolean;
  optional?: boolean;
}

export interface Choices {
  title: string;
  params: Record<string, Choice>;
  /** The names of the slots which are wanted, by gap. */
  slots: Record<string, string>;
}

/** The literal attributes of a stage and its nested blocks, without those of its stages. */
function positions(node: Node, path = ''): { key: string; name: string; literal: Literal }[] {
  return [
    ...node.attrs.flatMap((attr) => attr.literals.map((literal, i) => {
      // The key of a value inside `{ }` names it better than the attribute.
      const key = attr.shape.startsWith('{') ? attr.shape.slice(0, nth(attr.shape, '?', i)).match(/(\w+)"? = $/)?.[1] : undefined;
      return { key: `${path}${attr.name}.${i}`, name: key ?? attr.name, literal };
    })),
    ...node.blocks.flatMap((block, i) => positions(block, `${path}${i}/`)),
  ];
}

const nth = (text: string, what: string, n: number) => {
  let at = -1;
  for (let i = 0; i <= n; i++) at = text.indexOf(what, at + 1);
  return at;
};

const off = (value: string) => value === 'false' || value === '""' || value === '``';

const unique = (name: string, taken: Set<string>) => {
  let out = name;
  for (let i = 2; taken.has(out); i++) out = `${name}_${i}`;
  taken.add(out);
  return out;
};

/** What the definition of these places needs: `optional` are the parameters which the user wants to be optional. */
export function propose(sample: Place, places: readonly Place[], wanted: Record<string, Choice> = {}): Proposal {
  const nodes = walk(sample.nodes).filter((node) => node.name.startsWith('stage.'));
  const order = walk(sample.nodes);
  const presence = new Map(nodes.map((node) => [node, places.map((place) => place.found.has(node))]));
  const groups = new Map<string, { name: string; values: (string | undefined)[]; positions: Position[] }>();
  for (const node of nodes) {
    const theirs = places.map((place) => {
      const other = place.found.get(node);
      return other && { place, list: positions(other) };
    });
    positions(node).forEach(({ key, name, literal }, i) => {
      const found = theirs.map((t) => t && { text: t.place.text, literal: t.list[i].literal });
      if (found.every((f) => !f || f.literal.value === literal.value)) return;
      const group = found.map((f) => f?.literal.value ?? '').join('\n');
      const id = `${order.indexOf(node)}:${key}`;
      const entry = groups.get(group)
        ?? { name, values: found.map((f) => f?.text.slice(f.literal.start, f.literal.end)), positions: [] };
      entry.positions.push({ node, literal, key: id });
      groups.set(group, entry);
    });
  }

  const taken = new Set<string>();
  const all: Proposal['params'] = [...groups.values()].map(({ name, values, positions: held }) => ({
    id: held[0].key, name: unique(name, taken), switch: false, taken: wanted[held[0].key]?.take !== false, optional: false,
    values, positions: held, guarded: [],
  }));
  const params = all.filter((param) => param.taken);

  const holders = (param: Proposal['params'][number]) => [...new Set(param.positions.map((p) => p.node))];
  const optional = (node: Node) => presence.get(node)!.includes(false);
  const contains = (outer: Node, inner: Node) => outer.start <= inner.start && inner.end <= outer.end;
  const usable = (param: Proposal['params'][number]) => param.values.every((value) => value === undefined || !off(value));
  const guard = (param: Proposal['params'][number], node: Node) => {
    if (!param.guarded.includes(node)) param.guarded.push(node);
  };

  // A parameter which the user wants optional, or whose every stage is missing somewhere.
  for (const param of params) {
    if (!usable(param) || !(wanted[param.id]?.optional || holders(param).every(optional))) continue;
    holders(param).forEach((node) => guard(param, node));
    param.optional = true;
  }

  const switches = new Map<string, Proposal['params'][number]>();
  for (const node of nodes) {
    if (!optional(node)) continue;
    const here = presence.get(node)!;
    // Its own parameters can tell whether the stage is wanted.
    const own = params.filter((param) => usable(param) && holders(param).every((h) => contains(node, h))
      && here.every((is, i) => is === (param.values[i] !== undefined)));
    if (own.length) {
      own.forEach((param) => {
        guard(param, node);
        param.optional = true;
      });
      continue;
    }
    // Inside a stage which is absent with the same places, its switch is enough.
    if (nodes.some((outer) => outer !== node && contains(outer, node) && String(presence.get(outer)) === String(here))) continue;
    const key = String(here);
    let param = switches.get(key);
    if (!param) {
      param = {
        id: `switch:${order.indexOf(node)}`, name: unique(`with_${node.name.slice(6)}`, taken), switch: true, taken: true,
        optional: true,
        values: here.map((is) => (is ? 'true' : undefined)), positions: [], guarded: [],
      };
      switches.set(key, param);
    }
    guard(param, node);
  }

  const gaps = new Map<string, Gap>();
  for (const place of places) for (const [id, { gap }] of ownStages(sample, place)) gaps.set(id, gap);
  const slotNames = new Set<string>();
  const sorted = [...gaps.values()].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((gap) => ({ ...gap, name: unique(gap.name, slotNames) }));
  return { params: [...all, ...switches.values()], gaps: sorted };
}

/** A parameter as the user named it. */
export function naming(param: Param, choices: Choices): { name: string; label: string } {
  const choice = choices.params[param.id];
  const name = choice?.name ?? param.name;
  const words = name.replace(/_/g, ' ').trim();
  return { name, label: choice?.label ?? words.charAt(0).toUpperCase() + words.slice(1) };
}

/** The parameters of the definition. */
export const named = (proposal: Proposal, choices: Choices) =>
  proposal.params.filter((param) => param.taken).map((param) => ({ ...param, ...naming(param, choices) }));

interface Edit {
  at: number;
  to: number;
  text: string;
}

const edited = (text: string, edits: Edit[]) =>
  [...edits].sort((a, b) => b.at - a.at || b.to - a.to).reduce((out, e) => out.slice(0, e.at) + e.text + out.slice(e.to), text);

/** The text of `blocks/<id>.stages`. `unit` is the indent step. */
export function definitionText(sample: Place, proposal: Proposal, choices: Choices, unit: string): string {
  const params = named(proposal, choices);
  const slots = proposal.gaps.filter((gap) => choices.slots[gap.id] !== undefined);
  // The sample without the indentation of its place; positions are found in that text.
  const text = dedent(sample.text);
  const order = walk(sample.nodes);
  const own = walk(parse(text));
  const moved = (node: Node) => own[order.indexOf(node)];
  const lineStart = (at: number) => text.lastIndexOf('\n', at - 1) + 1;
  const indent = (at: number) => indentOf(text.slice(lineStart(at), at));

  const edits: Edit[] = [];
  for (const param of params) {
    for (const { node, literal } of param.positions) {
      const index = positions(node).findIndex((p) => p.literal === literal);
      const at = positions(moved(node))[index].literal;
      edits.push({ at: at.start, to: at.end, text: `"\${${param.name}}"` });
    }
  }
  // Before the slots: of two insertions at one place the slot then stands in front of the condition.
  const conditions = new Map<Node, string[]>();
  for (const param of params) {
    for (const node of param.guarded) conditions.set(node, [...(conditions.get(node) ?? []), param.name]);
  }
  for (const [node, names] of conditions) {
    const at = moved(node).start;
    edits.push({ at, to: at, text: names.map((name) => `// if: ${name}\n${indent(at)}`).join('') });
  }

  for (const gap of slots) {
    const slot = `stage.slot "${choices.slots[gap.id]}" {}`;
    const parent = gap.parent && moved(gap.parent);
    const siblings = parent ? parent.stages : parse(text);
    if (gap.index) {
      const before = siblings[gap.index - 1];
      edits.push({ at: before.end, to: before.end, text: `\n\n${indent(before.start)}${slot}` });
    } else if (siblings.length) {
      const first = siblings[0];
      edits.push({ at: first.lead, to: first.lead, text: `${slot}\n\n${indent(first.start)}` });
    } else {
      const at = lineStart(parent!.close);
      edits.push({ at, to: at, text: `${indent(parent!.close)}${unit}${slot}\n` });
    }
  }
  const header = [`// title: ${choices.title.trim()}`, ...params.map((p) => `// param: ${p.name} ${p.label}`)];
  return `${header.join('\n')}\n\n${edited(text, edits).trimEnd()}\n`;
}

/** The `stage.use` which stands for `places[index]`, without the indentation of its place. */
export function useText(id: string, sample: Place, places: readonly Place[], index: number, proposal: Proposal, choices: Choices,
  unit: string): string {
  const place = places[index];
  const values = named(proposal, choices).flatMap((param) => {
    // A required one is needed also where its stages are switched off.
    const value = param.values[index] ?? (param.optional ? undefined : param.values.find((v) => v !== undefined));
    return value === undefined ? [] : [[param.name, value]];
  });
  const width = Math.max(0, ...values.map(([name]) => name.length));
  const lines = values.map(([name, value]) => `${unit}${name.padEnd(width)} = ${value}`);
  const own = ownStages(sample, place);
  for (const gap of proposal.gaps) {
    const slot = choices.slots[gap.id];
    const stages = own.get(gap.id)?.nodes;
    if (slot === undefined || !stages) continue;
    const content = stages.map((node) => {
      // With the comment above and without its indentation.
      const raw = place.text.slice(place.text.lastIndexOf('\n', node.lead) + 1, node.end).replace(/\r\n/g, '\n');
      return dedent(raw).replace(/^[ \t]+/, '');
    }).join('\n');
    const inner = content.split('\n').map((line) => (line ? unit + unit + line : line)).join('\n');
    lines.push(`${unit}slot "${slot}" {\n${inner}\n${unit}}`);
  }
  return `stage.use "${id}" {\n${lines.map((line) => `${line}\n`).join('')}}`;
}

/** The comments of the places which the save drops: all but those above them and in their slots. */
export function lostComments(sample: Place, place: Place, proposal: Proposal, choices: Choices): string[] {
  const kept = [...ownStages(sample, place)].flatMap(([id, { nodes }]) => (choices.slots[id] === undefined ? []
    : nodes.flatMap((node) => comments(place.text.slice(node.lead, node.end)))));
  return comments(place.text).filter((comment) => {
    const at = kept.indexOf(comment);
    if (at >= 0) kept.splice(at, 1);
    return at < 0;
  });
}

/** The id of a block by its title; empty if the title has no Latin letter or digit. */
export const idOf = (title: string) =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[_\d]+|_+$/g, '').slice(0, 63);

/** Why the choices cannot make a definition; undefined if they can. */
export function choiceProblem(id: string, taken: readonly string[], proposal: Proposal, choices: Choices): string | undefined {
  if (!choices.title.trim()) return 'Give the block a name.';
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(id)) return 'The id is a small letter, then small letters, digits and "_".';
  if (taken.includes(id)) return `There is a block "${id}" already.`;
  const names = named(proposal, choices).map((p) => p.name);
  const bad = names.find((name, i) => !/^[A-Za-z_]\w*$/.test(name) || names.indexOf(name) !== i);
  if (bad !== undefined) return `"${bad}" cannot be the name of a parameter: letters, digits and "_", each name once.`;
  const slots = proposal.gaps.flatMap((gap) => choices.slots[gap.id] ?? []);
  if (slots.some((name, i) => !/^\w+$/.test(name) || slots.indexOf(name) !== i)) {
    return 'A slot needs a name of letters, digits and "_", each name once.';
  }
  return undefined;
}

// The check of the places: their expansion must be what stands there now.

const componentHead = (i: number) => `loki.process "p${i}" {\n`;

/** The body of POST api/expand: the definition, and every `stage.use` in a component of its own, in place of `file`. */
export const checkBody = (id: string, definition: string, file: string, uses: readonly string[]) => JSON.stringify({
  files: [
    { name: `blocks/${id}.stages`, content: definition },
    { name: file, content: uses.map((use, i) => `${componentHead(i)}${use}\n}\n`).join('') },
  ],
});

/** For every place the first difference of the expansion to its stages; undefined: they are equal. */
export function checkPlaces(expanded: string, places: readonly Place[]): (string | undefined)[] {
  const bodies = expanded.replace(/\r\n/g, '\n').split(/^loki\.process "p\d+" \{$/m).slice(1);
  return places.map((place, i) => firstDifference(place.nodes, parse(bodies[i] ?? '')));
}

/** The file with `uses` in place of the stages of the places. */
export function replaced(source: string, places: readonly Pick<Place, 'start' | 'end' | 'indent'>[],
  uses: readonly string[]): string {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  return decode(new ByteText(source).spliced(places.map((place, i) => {
    // A line inside a raw string is part of its value.
    const quoted = rawStringLines(uses[i]);
    const text = uses[i].split('\n').map((line, n) => (n && line && !quoted.has(n) ? place.indent + line : line)).join(eol);
    return { from: place.start, to: place.end, text };
  })));
}
