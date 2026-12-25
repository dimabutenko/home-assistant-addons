// Real lines for the dry runs, read from the live debugging streams of the running Alloy (GET api/v0/web/debug/<id>).
import type { ComponentData } from './api.ts';
import type { Labels } from './dryrun.ts';

export interface Captured {
  line: string;
  labels: Labels;
}

export const MAX_CAPTURED = 50;

const SEPARATOR = '|;|';
/** The source types whose live debugging shows the labels before the relabel rules. */
const SOURCES = ['loki.source.api', 'loki.source.journal', 'loki.source.syslog'];

/** The sources whose `relabel_rules` take the rules of the component. */
export function ruleSources(all: ComponentData[], id: string): string[] {
  return all
    .filter((c) => SOURCES.includes(c.name) && c.refs.some((r) => r.target === id && r.export === 'rules'))
    .map((c) => c.id);
}

const ESCAPES: Record<string, string> = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '"': '"', '\\': '\\' };

/** The Go quoted string at `at` and where it ends; undefined: there is none. */
function quoted(text: string, at: number): [string, number] | undefined {
  const match = /"(?:\\.|[^"\\])*"/y;
  match.lastIndex = at;
  const found = match.exec(text);
  if (!found) return undefined;
  const value = found[0].slice(1, -1).replace(
    /\\(?:x([0-9a-f]{2})|u([0-9a-f]{4})|U([0-9a-f]{8})|(.))/g,
    (_, x, u, wide, c) => (c === undefined ? String.fromCodePoint(parseInt(x ?? u ?? wide, 16)) : ESCAPES[c] ?? c),
  );
  return [value, match.lastIndex];
}

/** `{a="x", b="y"}` that is the whole of `text`. */
function labelSet(text: string): Labels | undefined {
  if (!text.startsWith('{') || !text.endsWith('}')) return undefined;
  const labels: Labels = {};
  const name = /([^"{}=, ]+)=/y;
  let at = 1;
  while (at < text.length - 1) {
    name.lastIndex = at;
    const key = name.exec(text)?.[1];
    const value = key === undefined ? undefined : quoted(text, name.lastIndex);
    if (key === undefined || !value) return undefined;
    labels[key] = value[0];
    at = value[1];
    if (at < text.length - 1) {
      if (!text.startsWith(', ', at)) return undefined;
      at += 2;
    }
  }
  return labels;
}

/** The entry that enters a loki.process. The line is written as it is, so what follows it is searched from the end. */
function processEntry(message: string): Captured | undefined {
  const head = /^\[IN\]: timestamp: .*?, entry: /.exec(message)?.[0];
  if (head === undefined) return undefined;
  const rest = message.slice(head.length);
  const end = rest.lastIndexOf(', structured_metadata: ');
  const before = rest.slice(0, end < 0 ? 0 : end);
  const mark = ', labels: ';
  for (let at = before.lastIndexOf(mark); at >= 0; at = before.lastIndexOf(mark, at - 1)) {
    const labels = labelSet(before.slice(at + mark.length));
    if (labels) return { line: before.slice(0, at), labels };
    if (!at) break;
  }
  return undefined;
}

/** An entry as a source got it, with the labels before its relabel rules. */
function sourceEntry(message: string): Captured | undefined {
  if (!message.startsWith('[IN] New Log:')) return undefined;
  const start = message.indexOf('\n  Message: ');
  const line = start < 0 ? undefined : quoted(message, start + '\n  Message: '.length);
  const original = /\n  - Original: (\{.*\})\n?$/.exec(message)?.[1];
  const labels = original === undefined ? undefined : labelSet(original);
  return line && labels ? { line: line[0], labels } : undefined;
}

/** The entries of the whole messages in `buffer` and the beginning of the next message. */
export function readStream(buffer: string): { entries: Captured[]; rest: string } {
  const parts = buffer.split(SEPARATOR);
  const rest = parts.pop()!;
  const entries = parts.map((m) => processEntry(m) ?? sourceEntry(m)).filter((e) => e !== undefined);
  return { entries, rest };
}

/** The label inputs of a dry run: the offered names, then the other labels as rows. An entry brings at most 64. */
export function labelRows(names: string[], labels: Labels): { values: Labels; extra: [string, string][] } {
  return {
    values: Object.fromEntries(names.map((n) => [n, labels[n] ?? ''])),
    extra: Object.entries(labels).filter(([n]) => !names.includes(n)),
  };
}
