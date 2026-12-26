// Which parts of the source text of a block can be explained: names of blocks and attributes, and references to other
// components. The text is only read as far as needed for this; strings and comments are skipped.
import { COMMON_ATTRS, ROOT_DOC } from './component.ts';
import type { BlockDoc } from './doc.ts';

/** A part of a text: offsets in characters. */
export interface Term {
  from: number;
  to: number;
  hint: string;
}

const EXPORTS: Record<string, string> = {
  receiver: 'its input, the place log lines or metrics are sent to',
  rules: 'its list of relabel rules',
  output: 'its targets after the rules',
  targets: 'the list of targets it found',
};

/** `loki.relabel.push.rules`: the type, the label and the export. */
export function referenceHint(reference: string): string {
  const parts = reference.split('.');
  const taken = parts.pop()!;
  const label = parts.pop()!;
  return `A reference to another block. ${parts.join('.')} is its type, ${label} its label, `
    + `${taken} what is taken from it: ${EXPORTS[taken] ?? 'a value that it exports'}.`;
}

// A string or a comment (skipped), a name with dots, or a brace.
const TOKEN = /"(?:\\.|[^"\\\n])*"|`[^`]*`|\/\/[^\n]*|\/\*[\s\S]*?\*\/|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|[{}]/g;
const ASSIGNED = /^\s*=(?!=)/;
/** A block header behind its name, with or without a label. */
const OPENS = /^[ \t]*(?:"(?:\\.|[^"\\\n])*"[ \t]*)?\{/;

export function explain(text: string): Term[] {
  const terms: Term[] = [];
  // The open braces: the description of a block, or nothing for a block without one; null for an object value.
  const open: (BlockDoc | undefined | null)[] = [];
  // Set by a block header for its brace.
  let header: { doc?: BlockDoc } | undefined;

  for (const match of text.matchAll(TOKEN)) {
    const [token] = match;
    if (token === '{') {
      open.push(header ? header.doc : null);
      header = undefined;
    } else if (token === '}') open.pop();
    else if (/^[A-Za-z_]/.test(token)) {
      const from = match.index;
      const rest = text.slice(from + token.length);
      const block = open.length ? open[open.length - 1] : ROOT_DOC;
      let hint: string | undefined;
      if (block !== null && ASSIGNED.test(rest)) {
        hint = block?.attrs?.[token] ?? COMMON_ATTRS[token];
      } else if (block !== null && OPENS.test(rest)) {
        header = { doc: block?.blocks?.[token] };
        hint = header.doc?.hint;
      } else if (token.split('.').length >= 4 && !/^\s*\(/.test(rest)) {
        hint = referenceHint(token);
      }
      if (hint) terms.push({ from, to: from + token.length, hint });
    }
  }
  return terms;
}
