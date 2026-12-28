// The page of a definition of a reusable block: the definition as a file of one component, so the stage list and the stage
// forms work on it, its parameters, its places, and what a change of the definition does to them.
import type { ArgData, BlockData, FileData, PipelineData, StageData } from './api.ts';
import type { FileChange } from './change.ts';
import { byteLength } from './edit.ts';
import { stringLiteral } from './fields.ts';
import { indentOf } from './lines.ts';
import { dedent, replaced } from './make.ts';
import { ByteText } from './splice.ts';

export const isDefinition = (name: string) => name.startsWith('blocks/');

const HEAD = 'loki.process "_" {\n';
const TAIL = '}\n';
const HEADER = /^[ \t]*\/\/[ \t]*(title|param):[ \t]*(.*?)[ \t]*$/;

/** A blank line behind the header: else it would be the comment of the first stage and move with it. */
export function normalized(text: string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/(?<=\n)/);
  let after = 0;
  for (let i = 0; i < lines.length && /^\s*(\/\/|$)/.test(lines[i].trimEnd()); i++) {
    if (HEADER.test(lines[i].trimEnd())) after = i + 1;
  }
  if (after && after < lines.length && lines[after].trim()) lines.splice(after, 0, eol);
  const out = lines.join('');
  return out && !out.endsWith('\n') ? out + eol : out;
}

const shiftArg = (arg: ArgData, by: number): ArgData => ({
  ...arg, start: arg.start + by, end: arg.end + by, nameStart: arg.nameStart + by,
  args: arg.args?.map((a) => shiftArg(a, by)),
});

const shiftStage = (stage: StageData, by: number): StageData => ({
  ...stage, start: stage.start + by, end: stage.end + by, commentStart: stage.commentStart + by,
  args: stage.args.map((a) => shiftArg(a, by)), stages: stage.stages.map((s) => shiftStage(s, by)),
});

/** The definition as a file with one loki.process around its stages; `hash` tells the versions of the draft apart. */
export function asFile(definition: BlockData, hash: string): FileData {
  const source = HEAD + definition.source + TAIL;
  const by = byteLength(HEAD);
  return {
    name: definition.name, hash, source,
    components: [{
      id: definition.name, name: 'loki.process', label: definition.name, comment: '', commentStart: 0, line: 1,
      start: 0, end: byteLength(source) - 1, raw: source.trimEnd(), args: [], refs: [], rules: [],
      stages: definition.stages.map((s) => shiftStage(s, by)),
    }],
  };
}

/** The text of the definition out of the text of its file. */
export const fromFile = (source: string) => normalized(source.slice(HEAD.length, source.lastIndexOf('}')));

export interface Declared {
  name: string;
  label: string;
}

/** The header, as written: the backend lists no parameters of a definition with an error. */
export function headerParams(text: string): Declared[] {
  return text.split('\n').flatMap((line) => {
    const found = HEADER.exec(line.trimEnd());
    if (found?.[1] !== 'param') return [];
    const [name, ...label] = found[2].split(' ');
    return [{ name, label: label.join(' ').trim() }];
  });
}

export function addParam(text: string, name: string, label: string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/(?<=\n)/);
  let after = 0;
  lines.forEach((line, i) => {
    if (HEADER.test(line.trimEnd())) after = i + 1;
  });
  lines.splice(after, 0, `// param: ${name} ${label}`.trimEnd() + eol);
  return normalized(lines.join(''));
}

const STRING_OR_COMMENT = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|`[^`]*`/g;

/** Whether a string of the definition holds `${name}`. */
export const holds = (text: string, name: string) =>
  [...text.matchAll(STRING_OR_COMMENT)].some(([t]) => t[0] !== '/' && t.includes(`\${${name}}`));

/** Without the parameter: `value`, as written in a place, stays where it stood, and its conditions go. */
export function removeParam(text: string, name: string, value: string): string {
  const mark = `\${${name}}`;
  const plain = stringLiteral(value) ?? value;
  const inner = JSON.stringify(plain).slice(1, -1);
  const kept = text.split(/(?<=\n)/).filter((line) => {
    const header = HEADER.exec(line.trimEnd());
    if (header) return !(header[1] === 'param' && header[2].split(' ')[0] === name);
    return !new RegExp(`^[ \\t]*//[ \\t]*if:[ \\t]*${name}[ \\t]*$`).test(line.trimEnd());
  }).join('');
  return normalized(kept.replace(STRING_OR_COMMENT, (token) => {
    if (token[0] === '/' || !token.includes(mark)) return token;
    if (token.slice(1, -1) === mark) return value;
    return token.split(mark).join(token[0] === '`' ? plain : inner);
  }));
}

export interface Use {
  file: FileData;
  data: StageData;
  /** The loki.process. */
  component: string;
}

/** Every `stage.use` of the block in all files. */
export function usesOf(pipeline: PipelineData, id: string): Use[] {
  return pipeline.files.flatMap((file) => file.components.filter((c) => c.name === 'loki.process').flatMap((component) => {
    const walk = (list: readonly StageData[]): Use[] => list.flatMap((data) => (data.type !== 'use' ? walk(data.stages)
      : data.label === id ? [{ file, data, component: component.label }] : []));
    return walk(component.stages);
  }));
}

/** A typed value as it is written in a place: a number, a bool and a quoted string as they are, else a string. */
export const written = (value: string) =>
  (/^(true|false|-?\d+(\.\d+)?|"(\\.|[^"\\])*"|`[^`]*`)$/.test(value) ? value : JSON.stringify(value));

/** The stage.use without the attributes `removed` and with `added` behind the others, without the indentation of its place. */
export function rewritten(file: FileData, data: StageData, removed: ReadonlySet<string>, added: [string, string][],
  unit: string): string {
  const bytes = new ByteText(file.source);
  const raw = bytes.text(data.start, data.end);
  const at = (offset: number) => bytes.text(data.start, offset).length;
  const kept = data.args.filter((a) => !removed.has(a.name));
  const width = Math.max(0, ...kept.map((a) => a.name.length), ...added.map(([name]) => name.length));
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const lineStart = (i: number) => raw.lastIndexOf('\n', i - 1) + 1;
  const lineEnd = (i: number) => (raw.indexOf('\n', i) < 0 ? raw.length : raw.indexOf('\n', i) + 1);
  const closing = indentOf(raw.slice(raw.lastIndexOf('\n') + 1));
  const first = data.args[0];
  const indent = first ? indentOf(raw.slice(lineStart(at(first.nameStart)), at(first.nameStart))) : closing + unit;
  const lines = added.map(([name, value]) => `${indent}${name.padEnd(width)} = ${value}${eol}`).join('');

  const edits: { from: number; to: number; text: string }[] = [];
  for (const arg of data.args) {
    if (removed.has(arg.name)) edits.push({ from: lineStart(at(arg.nameStart)), to: lineEnd(at(arg.end)), text: '' });
    else edits.push({ from: at(arg.nameStart) + arg.name.length, to: at(arg.start), text: `${' '.repeat(width - arg.name.length)} = ` });
  }
  if (lines) {
    const last = data.args.at(-1);
    const open = raw.indexOf('{') + 1;
    if (last) edits.push({ from: lineEnd(at(last.end)), to: lineEnd(at(last.end)), text: lines });
    else if (raw.slice(open, lineEnd(open)).trim() === '') edits.push({ from: lineEnd(open), to: lineEnd(open), text: lines });
    else edits.push({ from: open, to: open, text: eol + lines + closing });
  }
  // From the end; of two edits at one place the removal is done first.
  edits.sort((a, b) => b.from - a.from || b.to - a.to);
  return dedent(edits.reduce((text, e) => text.slice(0, e.from) + e.text + text.slice(e.to), raw));
}

/** The files with `text` in place of the stage.use of each use; unchanged files are left out. */
export function placeChanges(uses: readonly Use[], texts: readonly string[]): FileChange[] {
  const files = new Map(uses.map((use) => [use.file.name, use.file]));
  return [...files.values()].flatMap((file) => {
    const bytes = new ByteText(file.source);
    const own = uses.flatMap((use, i) => (use.file.name === file.name ? [{ use, text: texts[i] }] : []));
    const places = own.map(({ use: { data } }) => ({
      start: data.start, end: data.end, indent: indentOf(bytes.text(bytes.lineStart(data.start), data.start)),
    }));
    const content = replaced(file.source, places, own.map((o) => o.text));
    return content === file.source ? [] : [{ name: file.name, before: file, content }];
  });
}
