// Stands in for the backend in the model tests.
import type { ArgData, NodeData } from './api.ts';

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
  const args: ArgData[] = [];
  const open = source.indexOf('{', start) + 1;
  // Like the backend: a component does not list its rules.
  const body = source.slice(open, end - 1).replace(/^\s*rule \{[^{}]*\}/gm, (m) => m.replace(/[^\n]/g, ' '));
  for (const m of body.matchAll(/(\w+)([ \t]*=[ \t]*)("(?:\\.|[^"\\\n])*"|`[^`]*`|\[[^\]]*\]|[^\s}]+(?:\([^)]*\))?)/g)) {
    const nameStart = open + m.index;
    const from = nameStart + m[1].length + m[2].length;
    args.push({ name: m[1], raw: m[3], start: bytes(from), end: bytes(from + m[3].length), nameStart: bytes(nameStart) });
  }
  return {
    comment: comment.join('\n'), commentStart: bytes(commentStart), line: 1, start: bytes(start), end: bytes(end),
    raw: source.slice(start, end), args,
  };
}
