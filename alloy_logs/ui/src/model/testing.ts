// Stands in for the backend in the model tests.
import type { ArgData, NodeData } from './api.ts';

// A comment or a string to skip, a nested block, or an attribute.
const STATEMENT = /\/\/[^\n]*|(\w+)[ \t]*\{|(\w+)([ \t]*=[ \t]*)("(?:\\.|[^"\\\n])*"|`[^`]*`|\[[^\]]*\]|\{[^}]*\}|[^\s}]+(?:\([^)]*\))?)/g;

function closing(source: string, open: number): number {
  let depth = 0;
  for (let at = open; ; at++) {
    if (source[at] === '"' || source[at] === '`') at = source.indexOf(source[at], at + 1);
    else if (source[at] === '{') depth++;
    else if (source[at] === '}' && !--depth) return at + 1;
  }
}

function statements(source: string, from: number, to: number, bytes: (at: number) => number): ArgData[] {
  const args: ArgData[] = [];
  const find = new RegExp(STATEMENT);
  find.lastIndex = from;
  for (let m = find.exec(source); m && m.index < to; m = find.exec(source)) {
    const [, block, name, equals, raw] = m;
    if (block) {
      const end = closing(source, find.lastIndex - 1);
      args.push({
        name: block, raw: source.slice(m.index, end), start: bytes(m.index), end: bytes(end), nameStart: bytes(m.index),
        args: statements(source, find.lastIndex, end - 1, bytes),
      });
      find.lastIndex = end;
    } else if (name) {
      const value = m.index + name.length + equals.length;
      args.push({ name, raw, start: bytes(value), end: bytes(value + raw.length), nameStart: bytes(m.index) });
    }
  }
  return args;
}

/** The block at `header` as the backend would send it: one attribute per line or one-line block, byte offsets. */
export function node(source: string, header: string): NodeData {
  const bytes = (to: number) => Buffer.byteLength(source.slice(0, to));
  const start = source.indexOf(header);
  let depth = 0;
  let end = source.indexOf('{', start);
  for (; ; end++) {
    if (source[end] === '"' || source[end] === '`') end = source.indexOf(source[end], end + 1);
    else if (source[end] === '{') depth++;
    else if (source[end] === '}' && !--depth) break;
  }
  end++;
  let commentStart = source.lastIndexOf('\n', start) + 1;
  const comment: string[] = [];
  while (commentStart > 0) {
    const above = source.lastIndexOf('\n', commentStart - 2) + 1;
    const line = source.slice(above, commentStart).trim();
    if (!line.startsWith('//')) break;
    comment.unshift(line.slice(2).trim());
    commentStart = above;
  }
  const open = source.indexOf('{', start) + 1;
  // Like the backend: a component does not list its rules.
  const body = source.slice(open, end - 1).replace(/^\s*rule \{[^{}]*\}/gm, (m) => m.replace(/[^\n]/g, ' '));
  const args = statements(source.slice(0, open) + body + source.slice(end - 1), open, end - 1, bytes);
  return {
    comment: comment.join('\n'), commentStart: bytes(commentStart), line: 1, start: bytes(start), end: bytes(end),
    raw: source.slice(start, end), args,
  };
}
