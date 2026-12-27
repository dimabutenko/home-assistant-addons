// The answer of POST api/match (backend/match.go) and what the block editor shows of it. Positions are indexes of a
// JavaScript string: the backend counts in UTF-16.
export const MAX_MATCH_LINES = 200;

export type Span = [number, number];

export interface MatchReply {
  /** The expression does not compile. */
  error?: string;
  /** Names of the captured pieces in order; '' for a piece without a name. */
  names: string[];
  lines: { match: Span | null; groups?: (Span | null)[]; replaced?: Replaced }[];
}

/** What stage.replace makes of a line: the pieces it replaces, the line after and the new pieces in it. */
export interface Replaced {
  spans: Span[];
  after: string;
  inserted: Span[];
}

/** What a line is to stage.multiline: the start of an entry, a part of it, or a line before the first start. */
export type EntryPart = 'start' | 'joined' | 'alone';

export function entryParts(starts: boolean[]): EntryPart[] {
  const first = starts.indexOf(true);
  return starts.map((start, i) => (start ? 'start' : first >= 0 && i > first ? 'joined' : 'alone'));
}

/** One value per line; empty lines are not values. */
export function pastedLines(text: string): string[] {
  return text.split(/\r?\n/).filter(Boolean);
}

export interface Segment {
  text: string;
  matched: boolean;
  /** In a captured piece; the matched part then. */
  captured: boolean;
}

/** The line cut where the match and the captured pieces begin and end. */
export function segments(line: string, match: Span | null, groups: (Span | null)[] = []): Segment[] {
  const pieces = groups.filter((g) => g !== null);
  const cuts = [...new Set([0, line.length, ...(match ?? []), ...pieces.flat()])].sort((a, b) => a - b);
  const inside = (span: Span, from: number, to: number) => span[0] <= from && to <= span[1];
  return cuts.slice(1).map((to, i) => {
    const from = cuts[i];
    return {
      text: line.slice(from, to),
      matched: !!match && inside(match, from, to),
      captured: pieces.some((g) => inside(g, from, to)),
    };
  });
}

/** The captured values of a line, each with the name of its piece or its number. */
export function capturedValues(line: string, names: string[], groups: (Span | null)[] = []): { name: string; value: string }[] {
  return groups.flatMap((g, i) => (g ? [{ name: names[i] || String(i + 1), value: line.slice(...g) }] : []));
}

/** A line filter of stage.match, with its number in the window. */
export interface LineFilter {
  number: number;
  not: boolean;
  regex: string;
}

export interface Filtered {
  passes: boolean;
  /** What the filters that look for something found in the line. */
  spans: Span[];
  /** Why the line does not pass, filter by filter. */
  why: string[];
}

/** What all the filters together say of each line; `replies` has one answer per filter, in their order. */
export function filtered(count: number, filters: LineFilter[], replies: MatchReply[]): Filtered[] {
  return Array.from({ length: count }, (_, line) => {
    const found: Filtered = { passes: true, spans: [], why: [] };
    filters.forEach(({ number, not }, i) => {
      const match = replies[i].lines[line].match;
      if (!!match === not) {
        found.passes = false;
        found.why.push(`condition ${number} ${not ? 'matches, and must not' : 'does not match'}`);
      }
      if (match && !not) found.spans.push(match);
    });
    return found;
  });
}
