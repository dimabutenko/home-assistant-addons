/** Pure helpers of the device logs dialog (task 20). */

export type LogLevel = 'error' | 'warn' | 'info' | 'debug' | 'trace';
/** The level select: `all` shows everything, otherwise the chosen level and the more severe ones. */
export type LevelFilter = 'all' | LogLevel;

export interface DeviceLine {
  /** Receive time, ms since the epoch. */
  t: number;
  /** The line as the device printed it (may hold ANSI colour escapes). */
  text: string;
}

export const MAX_LINE_LENGTH = 2000;
export const MAX_LOG_LINES = 5000;

const RANK: Record<LogLevel, number> = { error: 0, warn: 1, info: 2, debug: 3, trace: 4 };
// eslint-disable-next-line no-control-regex
const ANSI_RE = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

export function stripAnsi(s: string): string {
  return s.replace(ANSI_RE, '').replace(/\u001b/g, '');
}

/** The level of a line printed by `esp-println` (`INFO - text`), or `null` for anything else (ROM banner, panic text). */
export function levelOf(line: string): LogLevel | null {
  const m = /^(ERROR|WARN|INFO|DEBUG|TRACE) - /.exec(stripAnsi(line));
  return m ? (m[1].toLowerCase() as LogLevel) : null;
}

/** Level and text filter. A line without a level is kept by the level filter (it is still searched by the text). */
export function passes(line: string, min: LevelFilter, text: string): boolean {
  if (min !== 'all') {
    const lv = levelOf(line);
    if (lv && RANK[lv] > RANK[min]) return false;
  }
  const q = text.trim().toLowerCase();
  return !q || stripAnsi(line).toLowerCase().includes(q);
}

/** Turns arbitrary chunks of text into whole lines. A partial last line is kept until its `\n` arrives. */
export class LineSplitter {
  private rest = '';

  push(chunk: string): string[] {
    const parts = (this.rest + chunk).split('\n');
    this.rest = parts.pop() ?? '';
    const out = parts.map((p) => p.replace(/\r$/, ''));
    if (this.rest.length > MAX_LINE_LENGTH) {
      out.push(this.rest.slice(0, MAX_LINE_LENGTH));
      this.rest = '';
    }
    return out.map((l) => (l.length > MAX_LINE_LENGTH ? l.slice(0, MAX_LINE_LENGTH) : l));
  }

  /** The unfinished line, if any (shown when the port closes). */
  flush(): string {
    const r = this.rest.replace(/\r$/, '');
    this.rest = '';
    return r;
  }
}

/** Append and keep at most `max` lines; returns the new list and how many old lines were dropped. */
export function appendCapped(
  lines: DeviceLine[],
  added: DeviceLine[],
  max = MAX_LOG_LINES,
): { lines: DeviceLine[]; dropped: number } {
  const all = lines.concat(added);
  const dropped = Math.max(0, all.length - max);
  return { lines: dropped ? all.slice(dropped) : all, dropped };
}

/** `HH:MM:SS.mmm` in local time. */
export function stamp(ms: number): string {
  const d = new Date(ms);
  const p = (n: number, w = 2): string => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

/** The text of the **Download .txt** file: one `[time] line` per line, colours removed. */
export function toText(lines: DeviceLine[]): string {
  return lines.map((l) => `[${stamp(l.t)}] ${stripAnsi(l.text)}`).join('\n') + (lines.length ? '\n' : '');
}
