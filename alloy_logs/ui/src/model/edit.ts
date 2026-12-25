// Builds the new content of a file from the edited text of one element. All offsets are byte offsets into the UTF-8 file;
// everything outside the edited comment and element is copied byte for byte.
import { lineStartAt } from './lines.ts';

export const MAX_CONTENT = 512 * 1024;

export interface Element {
  comment: string;
  commentStart: number;
  start: number;
  end: number;
}

export interface Fields {
  comment: string;
  code: string;
}

export interface Draft {
  /** The fields as the editor shows them first. */
  fields: Fields;
  /** false when something else precedes the element on its line. */
  commentEditable: boolean;
  /** The new file content; a field equal to `fields` keeps its original bytes. */
  build: (edited: Fields) => string;
}

const encoder = new TextEncoder();
// ignoreBOM keeps a byte order mark in the text, otherwise a save would drop it.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export function byteLength(text: string): number {
  return encoder.encode(text).length;
}

export function openElement(source: string, element: Element): Draft {
  const bytes = encoder.encode(source);
  const text = (from: number, to?: number) => decoder.decode(bytes.subarray(from, to));
  const { start, end, commentStart } = element;
  const lineStart = lineStartAt(bytes, start);
  const before = text(lineStart, start);
  // A byte order mark in front of the first element is not something else on its line.
  const commentEditable = /^\ufeff?[ \t]*$/.test(before);
  const indent = commentEditable ? before.replace('\ufeff', '') : '';
  const eol = source.includes('\r\n') ? '\r\n' : '\n';

  const lines = text(start, end).replace(/\r\n/g, '\n').split('\n');
  const dedent = lines.slice(1).every((l) => l === '' || (l.startsWith(indent) && l.length > indent.length));
  const fields: Fields = {
    comment: element.comment,
    code: lines.map((l, i) => (i && dedent ? l.slice(indent.length) : l)).join('\n'),
  };

  const build = (edited: Fields) => {
    let comment = text(commentStart, lineStart);
    if (commentEditable && edited.comment !== fields.comment) {
      const own = edited.comment.replace(/\n+$/, '');
      comment = own ? own.split('\n').map((l) => indent + (l ? `// ${l}` : '//') + eol).join('') : '';
      // The byte order mark stays the first thing in the file.
      if (text(commentStart, commentStart + 3).startsWith('\ufeff')) comment = '\ufeff' + comment.replace('\ufeff', '');
    }
    const code = edited.code === fields.code
      ? text(start, end)
      : edited.code.split('\n').map((l, i) => (i && dedent && l ? indent + l : l)).join(eol);
    let head = before;
    if (before.startsWith('\ufeff') && comment.startsWith('\ufeff')) head = before.slice(1);
    return text(0, commentStart) + comment + head + code + text(end);
  };

  return { fields, commentEditable, build };
}
