// A line diff of two versions of a file, cut to the changed lines and their context.

export interface DiffLine {
  /** ' ' unchanged, '-' removed, '+' added, '@' start of a hunk. */
  kind: ' ' | '-' | '+' | '@';
  text: string;
}

/** Above this many cells the changed middle is shown as removed and added instead of being matched. */
const MAX_CELLS = 4_000_000;

function middle(a: string[], b: string[]): DiffLine[] {
  const width = b.length + 1;
  const table = a.length * b.length <= MAX_CELLS ? new Uint32Array((a.length + 1) * width) : undefined;
  if (table) {
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        table[i * width + j] = a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
      }
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (table && i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ kind: ' ', text: a[i] });
      i++;
      j++;
    } else if (i < a.length && (j === b.length || !table || table[(i + 1) * width + j] >= table[i * width + j + 1])) {
      out.push({ kind: '-', text: a[i++] });
    } else {
      out.push({ kind: '+', text: b[j++] });
    }
  }
  return out;
}

export function diffLines(before: string, after: string, context = 3): DiffLine[] {
  const a = before.split('\n');
  const b = after.split('\n');
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const same = (lines: string[]): DiffLine[] => lines.map((text) => ({ kind: ' ', text }));
  const all = [
    ...same(a.slice(0, head)),
    ...middle(a.slice(head, a.length - tail), b.slice(head, b.length - tail)),
    ...same(a.slice(a.length - tail)),
  ];

  const keep = new Uint8Array(all.length);
  all.forEach((l, i) => {
    if (l.kind !== ' ') keep.fill(1, Math.max(0, i - context), i + context + 1);
  });
  const out: DiffLine[] = [];
  let line = 1; // in the old file
  all.forEach((l, i) => {
    if (keep[i]) {
      if (!keep[i - 1]) out.push({ kind: '@', text: `line ${line}` });
      out.push({ kind: l.kind, text: l.text.replace(/\r$/, '') });
    }
    if (l.kind !== '+') line++;
  });
  return out;
}
