// A regex of the beginning of a line, made from a line of the log. Only `\d+`, `\S+` and escaped text are generated.
import { quoteMeta } from './selector.ts';

export interface Part {
  text: string;
  /** A run of digits, a word, or what stays as written. */
  kind: 'number' | 'word' | 'text';
  /** true: any number or any word; false: this one. */
  any: boolean;
}

const RUNS = /(\d+)|(\p{L}[\p{L}\p{M}_]*)|[^\d\p{L}]+/gu;

/** Numbers may vary from the start, words are as written. */
export function splitParts(beginning: string): Part[] {
  return Array.from(beginning.matchAll(RUNS), ([text, number, word]): Part =>
    ({ text, kind: number ? 'number' : word ? 'word' : 'text', any: !!number }));
}

const write = (parts: Part[], anyWord: string) =>
  parts.map((p) => (!p.any ? quoteMeta(p.text) : p.kind === 'number' ? '\\d+' : anyWord)).join('');

/** The regex of the parts, without `^`: a variant of "starts with any of". */
export const beginningRegex = (parts: Part[]) => write(parts, '\\S+');

/** What `^` and the regex of the parts take from the line, as Alloy does; undefined: it does not match. */
export function matchedPart(parts: Part[], line: string): string | undefined {
  // \S of Go is all but ASCII white space; the one of JavaScript also leaves out the other spaces of Unicode.
  return new RegExp(`^(?:${write(parts, '[^\\t\\n\\f\\r ]+')})`).exec(line)?.[0];
}

/** The beginnings with one more: it takes the place of an empty one. */
export function withVariant(variants: string[], variant: string): string[] {
  const empty = variants.indexOf('');
  return empty < 0 ? [...variants, variant] : variants.map((v, i) => (i === empty ? variant : v));
}
