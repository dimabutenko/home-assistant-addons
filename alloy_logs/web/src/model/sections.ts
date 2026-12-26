// How the stages of a loki.process group into sections and what a stage.match does, told from what the stages write.
// Facts are from the reference pages and the source of Alloy v1.23.0.
import { literal } from './block.ts';
import { stringLiteral } from './fields.ts';
import type { Stage } from './stage.ts';

/** A label or structured metadata name that a stage sets: with a constant `value`, or computed from `source`. */
export interface Write {
  name: string;
  metadata: boolean;
  value?: string;
  source?: string;
}

export interface Section {
  title: 'Writes' | 'Removes' | 'Changes the line' | 'Drops lines' | 'Other';
  /** What is written or removed; empty for the other sections. */
  names: string;
  stages: Stage[];
}

export interface MatchResult {
  drops: boolean;
  writes: Write[];
  changesLine: boolean;
  /** The inner stages, not those of an inner match. */
  count: number;
}

const LINE = 'line';
const UNKNOWN = '?';

const arg = (stage: Stage, name: string) => stage.data.args.find((a) => a.name === name)?.raw;
/** The text of a string argument; `fallback` without one; undefined for an expression. */
const string = (stage: Stage, name: string, fallback = '') => {
  const raw = arg(stage, name);
  return raw === undefined ? fallback : stringLiteral(raw);
};

/** The `name = expression` entries of an object as written; undefined: `raw` is not an object. */
function entries(raw: string): [string, string][] | undefined {
  if (!raw.startsWith('{')) return undefined;
  const items = [''];
  let depth = 0;
  // Strings and comments are taken whole, so their commas and braces do not count.
  for (const [token] of raw.slice(1, -1).matchAll(/"(?:\\.|[^"\\])*"|`[^`]*`|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[\s\S]/g)) {
    if (token.startsWith('//') || token.startsWith('/*')) continue;
    if ('([{'.includes(token)) depth++;
    else if (')]}'.includes(token)) depth--;
    if (token === ',' && !depth) items.push('');
    else items[items.length - 1] += token;
  }
  return items.flatMap((item) => {
    const [, key, value] = /^\s*("(?:\\.|[^"\\])*"|\w+)\s*=\s*([\s\S]*?)\s*$/.exec(item) ?? [];
    return key === undefined ? [] : [[stringLiteral(key) ?? key, value] as [string, string]];
  });
}

/** The names of the named parts of a regex or pattern stage; none when it is not a literal. */
function parts(stage: Stage): string[] {
  const regex = stage.data.type === 'regex';
  const text = string(stage, regex ? 'expression' : 'pattern') ?? '';
  return [...text.matchAll(regex ? /\(\?P?<([A-Za-z_]\w*)>/g : /<([A-Za-z_]\w*)>/g)].map((m) => m[1]).filter((n) => n !== '_');
}

/** What a template reads: names of extracted values, `Value` for its own and `Entry` for the line. */
function references(template: string): string[] {
  return [...template.matchAll(/\{\{([\s\S]*?)\}\}/g)].flatMap(([, action]) => {
    const indexed = [...action.matchAll(/\bindex\s+\.\s+"(\w+)"/g)].map((m) => m[1]);
    const plain = action.replace(/"(?:\\.|[^"\\])*"|`[^`]*`/g, '""');
    return [...indexed, ...[...plain.matchAll(/(?<![\w.)])\.([A-Za-z_]\w*)/g)].map((m) => m[1])];
  });
}

/** Where the extracted value `name` comes from, as seen behind the stages `earlier`. */
function sourceOf(name: string, earlier: readonly Stage[]): string {
  for (let i = earlier.length - 1; i >= 0; i--) {
    const stage = earlier[i];
    const before = earlier.slice(0, i);
    const { type } = stage.data;
    if (type === 'template' && string(stage, 'source') === name) {
      const template = string(stage, 'template');
      const read = template === undefined ? [] : references(template).map((ref) => {
        if (ref === 'Entry') return LINE;
        return sourceOf(ref === 'Value' ? name : ref, before);
      });
      return [...new Set(read)].join(', ') || UNKNOWN;
    }
    const creates = type === 'regex' || type === 'pattern' ? parts(stage)
      : type === 'json' ? entries(arg(stage, 'expressions') ?? '')?.map(([key]) => key)
      : type === 'logfmt' ? entries(arg(stage, 'mapping') ?? '')?.map(([key]) => key)
      : undefined;
    if (creates?.includes(name)) return readSource(stage, before);
  }
  return name;
}

/** Where the value that a parsing stage reads comes from. */
function readSource(stage: Stage, earlier: readonly Stage[]): string {
  if (arg(stage, 'source') === undefined) return LINE;
  const source = string(stage, 'source');
  return source === undefined ? UNKNOWN : sourceOf(source, earlier);
}

/** What a stage sets, behind the stages `earlier`; a match has what all its inner stages set. */
function writesOf(stage: Stage, earlier: readonly Stage[]): Write[] {
  const { type } = stage.data;
  const metadata = type === 'structured_metadata';
  switch (type) {
    case 'static_labels':
    case 'labels':
    case 'structured_metadata': {
      const raw = arg(stage, 'values');
      const pairs = raw === undefined ? [] : entries(raw);
      // Not an object: which names it has cannot be told.
      const named: Write[] = !pairs ? [{ name: literal(raw!), metadata }] : pairs.map(([name, value]) => {
        const text = stringLiteral(value);
        if (type === 'static_labels') return { name, metadata, value: text ?? literal(value) };
        if (text === undefined) return { name, metadata, source: literal(value) };
        const from = text || name;
        // Structured metadata is not an extracted value, so there is nothing to trace.
        return { name, metadata, source: string(stage, 'source_type') === 'structured_metadata' ? from : sourceOf(from, earlier) };
      });
      const regex = metadata ? string(stage, 'regex') : '';
      return regex ? [...named, { name: `matching ${regex}`, metadata }] : named;
    }
    case 'regex':
    case 'pattern': {
      if (arg(stage, 'labels_from_groups') !== 'true') return [];
      const source = readSource(stage, earlier);
      return parts(stage).map((name) => ({ name, metadata: false, source }));
    }
    case 'cri':
    case 'docker':
      return [{ name: 'stream', metadata: false, source: LINE }];
    case 'match':
      return stage.children.flatMap((child, i) => writesOf(child, [...earlier, ...stage.children.slice(0, i)]));
    default:
      return [];
  }
}

function changesLine(stage: Stage): boolean {
  switch (stage.data.type) {
    case 'cri': case 'docker': case 'decolorize': case 'multiline': case 'output': case 'pack': case 'split_json':
      return true;
    // With a source the result goes to that extracted value.
    case 'replace': case 'luhn':
      return arg(stage, 'source') === undefined;
    case 'truncate':
      return stage.nested('rule').some((rule) => {
        const type = rule.args.find((a) => a.name === 'source_type');
        return !type || stringLiteral(type.raw) === 'line';
      });
    case 'match':
      return stage.children.some(changesLine);
    default:
      return false;
  }
}

function filters(stage: Stage): boolean {
  switch (stage.data.type) {
    case 'drop': case 'sampling':
      return true;
    case 'limit':
      return arg(stage, 'drop') === 'true';
    case 'match':
      return string(stage, 'action') === 'drop' || (stage.children.length > 0 && stage.children.every(filters));
    default:
      return false;
  }
}

const REMOVES = ['label_drop', 'label_keep', 'structured_metadata_drop'];
const marked = (name: string, metadata: boolean) => (metadata ? `${name} (structured metadata)` : name);

function removed(stage: Stage): string[] {
  const names = (stage.values().values?.text ?? '').split(', ').filter(Boolean);
  if (stage.data.type === 'label_keep') return names.length ? [`all except ${names.join(', ')}`] : [];
  return names.map((name) => marked(name, stage.data.type === 'structured_metadata_drop'));
}

/** The top-level stages in their runs, in order. */
export function sections(stages: readonly Stage[]): Section[] {
  type Kind = 'writes' | 'removes' | 'rest';
  const runs: { kind: Kind; names: Set<string>; stages: Stage[] }[] = [];
  stages.forEach((stage, i) => {
    let names = writesOf(stage, stages.slice(0, i)).map((w) => marked(w.name, w.metadata));
    let kind: Kind = names.length ? 'writes' : 'rest';
    if (REMOVES.includes(stage.data.type)) [kind, names] = ['removes', removed(stage)];
    const run = runs.at(-1);
    if (run && run.kind === kind && (kind !== 'writes' || names.some((n) => run.names.has(n)))) {
      run.stages.push(stage);
      for (const name of names) run.names.add(name);
    } else {
      runs.push({ kind, names: new Set(names), stages: [stage] });
    }
  });
  return runs.map((run) => ({
    title: run.kind === 'writes' ? 'Writes'
      : run.kind === 'removes' ? 'Removes'
      : run.stages.some(changesLine) ? 'Changes the line'
      : run.stages.every(filters) ? 'Drops lines'
      : 'Other',
    names: [...run.names].join(', '),
    stages: run.stages,
  }));
}

export const writeText = ({ name, value, source }: Write) => (
  value !== undefined ? `${name} = ${value}` : source !== undefined ? `${name} ← ${source}` : name);

/** What a stage.match does; `earlier` are the stages before it, outer ones included. */
export function matchResult(match: Stage, earlier: readonly Stage[]): MatchResult {
  const drops = string(match, 'action') === 'drop';
  const writes = drops ? [] : writesOf(match, earlier);
  return {
    drops,
    writes: [...new Map(writes.map((w) => [`${w.metadata} ${writeText(w)}`, w])).values()],
    changesLine: !drops && changesLine(match),
    count: match.children.length,
  };
}

/** The result in one line, as a closed match shows it. */
export function resultText(result: MatchResult): string {
  if (result.drops) return 'drops lines';
  return [result.writes.map(writeText).join(', '), result.changesLine ? 'changes the line' : ''].filter(Boolean).join(' · ');
}
