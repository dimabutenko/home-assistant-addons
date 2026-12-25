// What editing by whole lines needs to know about a text.

export const indentOf = (line: string) => /^\ufeff?([ \t]*)/.exec(line)![1];
export const blank = (line: string) => line.trim() === '';

/** The indent step of a file: the first line that is deeper than the `{` line above it. */
export function indentUnit(lines: string[]): string {
  for (let i = 1; i < lines.length; i++) {
    const outer = indentOf(lines[i - 1]);
    const inner = indentOf(lines[i]);
    if (lines[i - 1].trimEnd().endsWith('{') && !blank(lines[i]) && inner.length > outer.length && inner.startsWith(outer)) {
      return inner.slice(outer.length);
    }
  }
  return '\t';
}

/** Where the line of the byte at `at` begins. */
export const lineStartAt = (bytes: Uint8Array, at: number) => (at ? bytes.lastIndexOf(10, at - 1) + 1 : 0);
