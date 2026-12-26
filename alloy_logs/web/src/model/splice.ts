// The text of a file as bytes, the unit of all offsets of the backend: finding lines and cutting statements out.
import { blank, lineStartAt } from './lines.ts';

/** `text` in place of the bytes from `from` to `to`. */
export interface Splice {
  from: number;
  to: number;
  text: string;
}

const encoder = new TextEncoder();
// ignoreBOM keeps a byte order mark in the text, otherwise a save would drop it.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export const decode = (bytes: Uint8Array) => decoder.decode(bytes);

export class ByteText {
  readonly bytes: Uint8Array;

  constructor(source: string) {
    this.bytes = encoder.encode(source);
  }

  text(from: number, to?: number): string {
    return decode(this.bytes.subarray(from, to));
  }

  lineStart(at: number): number {
    return lineStartAt(this.bytes, at);
  }

  /** The position of the line end, the end of the file without one. */
  lineEnd(at: number): number {
    const found = this.bytes.indexOf(10, at);
    return found < 0 ? this.bytes.length : found;
  }

  /** Takes a statement out: an attribute or a nested block. */
  cutStatement({ nameStart, end }: { nameStart: number; end: number }): Splice {
    const from = this.lineStart(nameStart);
    const newline = this.lineEnd(end);
    const rest = this.text(end, newline);
    if (/\S/.test(this.text(from, nameStart))) return { from: nameStart, to: end, text: '' };
    if (!rest.trim()) return { from, to: Math.min(newline + 1, this.bytes.length), text: '' };
    // A comment behind the value stays.
    const gap = /^[ \t]*(?=\/\/)/.exec(rest);
    return { from: nameStart, to: gap ? end + gap[0].length : end, text: '' };
  }

  /** A removed block takes the blank line that separated it along. */
  cutBlock({ start, end }: { start: number; end: number }): Splice {
    const splice = this.cutStatement({ nameStart: start, end });
    if (!splice.from || splice.to <= end) return splice;
    const above = this.lineStart(splice.from - 1);
    const next = this.text(splice.to, this.lineEnd(splice.to)).trim();
    return blank(this.text(above, splice.from)) && (!next || next === '}') ? { ...splice, from: above } : splice;
  }

  /** The text without a top-level block and the comment above it. */
  withoutBlock({ commentStart, end }: { commentStart: number; end: number }): string {
    const cut = this.cutBlock({ start: commentStart, end });
    const rest = decode(this.spliced([cut]));
    if (cut.from) return rest;
    // The first block takes the blank lines below it instead; a byte order mark stays.
    const mark = this.text(0, end).startsWith('\ufeff') ? '\ufeff' : '';
    return mark + rest.replace(/^(?:[ \t]*\r?\n)+/, '');
  }

  spliced(splices: Splice[]): Uint8Array {
    let result = this.bytes;
    // From the end, so that the positions in front stay valid; of two insertions at one place the first given stays first.
    for (const { from, to, text } of [...splices].reverse().sort((a, b) => b.from - a.from)) {
      result = Uint8Array.from([...result.subarray(0, from), ...encoder.encode(text), ...result.subarray(to)]);
    }
    return result;
  }
}
