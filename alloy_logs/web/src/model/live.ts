// The messages of the live debugging stream of any component (GET api/v0/web/debug/<id>), kept as Alloy writes them.

export const SEPARATOR = '|;|';
/** How many messages are kept, and how many characters all of them may have. */
export const MAX_MESSAGES = 500;
export const MAX_CHARS = 2 * 1024 * 1024;

export interface Message {
  /** Counts the messages read, so a row keeps its identity. */
  number: number;
  text: string;
}

/** The whole messages in `buffer`, without the empty ones of the heartbeat, and the beginning of the next one. A beginning over the limit is let go. */
export function split(buffer: string): { messages: string[]; rest: string } {
  const parts = buffer.split(SEPARATOR);
  const rest = parts.pop()!;
  return { messages: parts.map((p) => p.replace(/\n+$/, '')).filter((p) => p), rest: rest.length > MAX_CHARS ? '' : rest };
}

/** The newest first: the new messages, in the order of the stream, before the kept ones, up to the limits. */
export function keep(kept: Message[], added: string[]): Message[] {
  const next = kept.length ? kept[0].number + 1 : 1;
  const all = [...added.map((text, i) => ({ number: next + i, text: text.slice(0, MAX_CHARS) })).reverse(), ...kept];
  let chars = 0;
  let count = 0;
  while (count < all.length && count < MAX_MESSAGES && chars + all[count].text.length <= MAX_CHARS) chars += all[count++].text.length;
  return all.slice(0, count);
}

/** What the view says when Alloy refuses the stream. */
export function refusal(message: string): string {
  if (/live debugging.*disabled/i.test(message)) {
    return 'Live debugging is off: turn on the add-on option live_debugging and restart.';
  }
  return `The stream cannot be read: ${message}`;
}
