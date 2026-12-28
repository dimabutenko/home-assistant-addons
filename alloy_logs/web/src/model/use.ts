// What the page knows about a place of a reusable block: its expansion from POST api/expand, as stages to show and as texts
// that can take its place.
import type { ArgData, BlockData, StageData } from './api.ts';
import type { Added } from './draft.ts';

/** One stage of the response of POST api/expand. */
export interface Origin {
  line: number;
  endLine: number;
  from: { file: string; line: number };
}

export interface ExpandResponse {
  files: Record<string, string>;
  stages: Record<string, Origin[]>;
}

/** A stage of the expansion of one place. */
export interface Expanded {
  data: StageData;
  /** Inside how many stage.match of the expansion. */
  depth: number;
  from: Origin['from'];
}

export interface Expansion {
  /** The text that stands for the place, without its indentation. */
  text: string;
  stages: Expanded[];
}

// The place is expanded alone, as the only stage of a component: the answer then has its text and nothing else.
const HEAD = 'loki.process "place" {\n';
const TAIL = '\n}\n';

/** The body of POST api/expand for the text of one stage.use; `file` is the one it is in. */
export const expandBody = (file: string, use: string) => JSON.stringify({ files: [{ name: file, content: HEAD + use + TAIL }] });

export function readExpansion({ files, stages }: ExpandResponse, file: string): Expansion {
  const lines = files[file].replace(/\r\n/g, '\n').slice(HEAD.length, -TAIL.length).split('\n');
  const open: number[] = [];
  return {
    text: lines.join('\n'),
    stages: (stages[file] ?? []).map(({ line, endLine, from }) => {
      while (open.length && open.at(-1)! < line) open.pop();
      const depth = open.length;
      open.push(endLine);
      // Line 2 of the sent file is the first line of the text.
      const raw = lines.slice(line - 2, endLine - 1).join('\n').trim();
      let first = line - 2;
      const comment: string[] = [];
      while (first > 0 && lines[first - 1].trim().startsWith('//')) comment.unshift(lines[--first].trim().slice(2).trim());
      const type = /^stage\.(\w+)/.exec(raw)?.[1] ?? 'new';
      const data: StageData = {
        type, comment: comment.join('\n'), commentStart: 0, line, start: 0, end: 0, raw, args: ownArgs(raw), stages: [],
      };
      return { data, depth, from };
    }),
  };
}

// A comment or a string to skip, a brace, or the start of an attribute.
const TOKEN = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|`[^`]*`|[{}[\]()]|\b(\w+)[ \t]*=[ \t]*/g;

/** The attributes of a block itself, as its title and summary need them; positions are not given. */
export function ownArgs(raw: string): ArgData[] {
  const args: ArgData[] = [];
  let depth = 0;
  let value: { name: string; start: number } | undefined;
  const end = (at: number) => {
    if (value) args.push({ name: value.name, raw: raw.slice(value.start, at).trim(), start: 0, end: 0, nameStart: 0 });
    value = undefined;
  };
  let last = 0;
  for (const match of raw.matchAll(TOKEN)) {
    const newline = raw.indexOf('\n', last);
    // A value ends with its line, unless a bracket is open there.
    if (value && depth === 1 && newline >= 0 && newline < match.index) end(newline);
    const [token, name] = match;
    if (/^[{[(]/.test(token)) depth++;
    else if (/^[}\])]/.test(token)) {
      if (--depth === 0) end(match.index);
    }
    else if (name && depth === 1) value = { name, start: match.index + token.length };
    else if (value && depth === 1 && token.startsWith('//')) end(match.index);
    last = match.index + token.length;
  }
  const newline = raw.indexOf('\n', last);
  end(newline < 0 ? raw.length : newline);
  return args;
}

/** The stages of the expansion as added blocks, which take the place of the stage.use; `comment` is the one above it. */
export function detached({ text }: Expansion, stages: readonly Expanded[], comment: string): Added[] {
  const lines = text.split('\n');
  const parts: string[] = [];
  let done = 0;
  for (const { data, depth } of stages) {
    const last = data.line - 2 + data.raw.split('\n').length;
    if (depth || last <= done) continue;
    parts.push(lines.slice(done, last).join('\n'));
    done = last;
  }
  const rest = lines.slice(done).join('\n');
  if (parts.length && rest.trim()) parts[parts.length - 1] += `\n${rest}`;
  return parts.map((part, i) => ({ comment: i ? '' : comment, code: part.replace(/^(?:[ \t]*\n)+/, '').trimEnd() }));
}

/** A row of an open block: a stage of its definition, or a slot, where own stages stand. */
export type Part = { stage: Expanded } | { slot: string; depth: number };

/** The stages of the definition as expanded, with the slots at their places. `written`: the slots of the place. */
export function parts(definition: BlockData | undefined, stages: readonly Expanded[], written: readonly string[]): Part[] {
  const slots: { slot: string; line: number; depth: number }[] = [];
  const walk = (list: readonly StageData[], depth: number) => list.forEach((stage) => {
    if (stage.type === 'slot') slots.push({ slot: stage.label!, line: stage.line, depth });
    walk(stage.stages, depth + 1);
  });
  walk(definition?.stages ?? [], 0);
  const out: Part[] = [];
  let next = 0;
  for (const stage of stages) {
    // Own stages of a slot are shown from the file.
    if (stage.from.file !== definition?.name) continue;
    while (next < slots.length && slots[next].line < stage.from.line) out.push(slots[next++]);
    out.push({ stage });
  }
  out.push(...slots.slice(next));
  // A slot which the definition does not have is an error; its stages must stay reachable.
  for (const slot of written) if (!slots.some((s) => s.slot === slot)) out.push({ slot, depth: 0 });
  return out;
}

/** The error of the expansion of one place, without the positions in the text that was sent. */
export function placeError(message: string, file: string): string {
  const name = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return message.replace(new RegExp(` \\(used in ${name}:\\d+\\)`, 'g'), '').replace(new RegExp(`^${name}:\\d+: `), '');
}
