// Pure logic: where does a diagnostic path (`sensor[0].i2c_id`) live in the YAML text?
// A small indentation scanner for block-style YAML (what the emitter writes and what ESPHome configs use):
// `key:` lines, `- ` sequence items (indented or at the same column as the key), `key: value` and `- key: value`.
// Flow collections and multi-line scalars are treated as the value of their key line. No YAML parser needed.

import { pathSegments } from './model';

const KEY = /^((?:"[^"]*"|'[^']*'|[^\s#:'"-][^:#]*?|-[^\s:][^:#]*?))\s*:(?:\s|$)/;

function unquote(k: any) {
  return /^(".*"|'.*')$/.test(k) ? k.slice(1, -1) : k.trim();
}

const join = (parent: string, key: string) => (parent ? `${parent}.${key}` : key);

/**
 * Index every path of the text: Map path -> {line, endLine} (0-based, inclusive; `endLine` = last line of its block).
 * The empty path is the whole document.
 */
export function indexPaths(text: any) {
  const lines = text.split('\n');
  const ranges = new Map();
  const stack: any[] = []; // {kind:'key'|'item', indent, dash?, path, items}
  let last = -1; // last content line seen
  const close = (e: any) => {
    const r = ranges.get(e.path);
    if (r) r.endLine = Math.max(r.line, last);
  };
  const popWhile = (pred: (e: any) => boolean) => {
    while (stack.length && pred(stack[stack.length - 1])) close(stack.pop());
  };
  const enterKey = (rest: string, col: number, parent: string, lineNo: number) => {
    const m = KEY.exec(rest);
    if (!m) return;
    const path = join(parent, unquote(m[1]));
    ranges.set(path, { line: lineNo, endLine: lineNo });
    stack.push({ kind: 'key', indent: col, path, items: 0 });
  };

  lines.forEach((raw: string, lineNo: number) => {
    const line = raw.replace(/\r$/, '');
    const body = line.trimStart();
    if (!body || body.startsWith('#') || body === '---') return;
    const indent = line.length - body.length;
    if (body.startsWith('- ') || body === '-') {
      popWhile((e: any) => (e.kind === 'key' ? e.indent > indent : e.dash >= indent));
      const owner = stack[stack.length - 1];
      if (owner?.kind === 'key') {
        const path = `${owner.path}[${owner.items++}]`;
        ranges.set(path, { line: lineNo, endLine: lineNo });
        stack.push({ kind: 'item', indent: indent + 2, dash: indent, path });
        const rest = body.slice(1).trimStart();
        const col = indent + (body.length - rest.length);
        if (rest) {
          // `- key: value` continues the item's mapping at the column of `key`.
          stack[stack.length - 1].indent = col;
          enterKey(rest, col, path, lineNo);
        }
      }
    } else {
      popWhile((e: any) => (e.kind === 'key' ? e.indent >= indent : e.indent > indent));
      const parent = stack[stack.length - 1]?.path ?? '';
      enterKey(body, indent, parent, lineNo);
    }
    last = lineNo;
  });
  while (stack.length) close(stack.pop());
  ranges.set('', { line: 0, endLine: Math.max(0, lines.length - 1) });
  return ranges;
}

/**
 * Locate a diagnostic path: the deepest existing prefix wins (an unknown field is reported at its owner).
 * Returns {line, endLine, from, to} where from/to are character offsets of the first line without indentation,
 * or null for the document root (no useful marker).
 */
export function locate(text: any, path: any, index: any = indexPaths(text)) {
  let segs = pathSegments(path);
  while (segs.length) {
    const key = segs.reduce((acc: string, s: string) => (s.startsWith('[') ? acc + s : acc ? `${acc}.${s}` : s), '');
    const r = index.get(key);
    if (r) return span(text, r);
    segs = segs.slice(0, -1);
  }
  return null;
}

function span(text: any, r: any) {
  const lines = text.split('\n');
  let from = 0;
  for (let i = 0; i < r.line; i++) from += lines[i].length + 1;
  const first = lines[r.line] ?? '';
  const lead = first.length - first.trimStart().length;
  const trail = first.replace(/\r$/, '').trimEnd().length;
  return { line: r.line, endLine: r.endLine, from: from + lead, to: from + Math.max(trail, lead) };
}

/** Line/column (1-based, as `/api/parse` reports them) -> character range of that line for the error marker. */
export function lineRange(text: any, line: any, column: number = 1) {
  const lines = text.split('\n');
  const i = Math.min(Math.max(line - 1, 0), lines.length - 1);
  let from = 0;
  for (let k = 0; k < i; k++) from += lines[k].length + 1;
  const len = lines[i].replace(/\r$/, '').length;
  const start = Math.min(from + Math.max(column - 1, 0), from + len);
  return { from: start, to: Math.max(start + 1, from + len) };
}

/** Diagnostics from `/api/validate` -> editor markers `{from, to, severity, message}` (root-level ones go to line 1). */
export function toMarkers(text: any, diags: any) {
  const index = indexPaths(text);
  return diags.map((d: any) => {
    const at = locate(text, d.path || '', index);
    const range = at ? { from: at.from, to: at.to } : lineRange(text, 1);
    return { ...range, severity: d.severity === 'error' ? 'error' : 'warning', message: d.message };
  });
}
