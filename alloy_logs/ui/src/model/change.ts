// The files of one save: the backend applies all of them or none.
import type { FileData } from './api.ts';
import { MAX_CONTENT, byteLength } from './edit.ts';

/** `maxTotal` of the backend. */
const MAX_TOTAL = 2 * MAX_CONTENT;

export interface FileChange {
  name: string;
  /** The file as it was when editing began: its `hash` belongs to the text that was edited. Absent: a new file. */
  before?: FileData;
  /** Absent: the file is removed. */
  content?: string;
}

export const changed = ({ before, content }: FileChange) => content !== before?.source;

/** Why the files are too large to be saved. */
export function sizeProblem(changes: FileChange[]): string | undefined {
  const sizes = changes.map((c) => byteLength(c.content ?? ''));
  if (sizes.some((size) => size > MAX_CONTENT)) return `A file would be larger than ${MAX_CONTENT / 1024} KiB.`;
  if (sizes.reduce((sum, size) => sum + size, 0) > MAX_TOTAL) return `The files would be larger than ${MAX_TOTAL / 1024} KiB together.`;
  return undefined;
}

/** The body of PUT api/file. A new file has no base, a removed one says so. */
export const saveBody = (changes: FileChange[]) => JSON.stringify({
  files: changes.filter(changed).map(({ name, before, content }) =>
    ({ name, base: before?.hash, content, delete: content === undefined ? true : undefined })),
});
