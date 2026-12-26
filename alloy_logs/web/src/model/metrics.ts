// The counters of GET /metrics of Alloy that the cards show.
export type Counter = 'received' | 'parseErrors' | 'dropped' | 'sent' | 'retries';

export type Counters = Partial<Record<Counter, number>>;

const METRICS: Record<string, Counter> = {
  loki_source_api_entries_written: 'received',
  loki_source_journal_target_lines_total: 'received',
  loki_source_syslog_entries_total: 'received',
  loki_source_journal_target_parsing_errors_total: 'parseErrors',
  loki_source_syslog_parsing_errors_total: 'parseErrors',
  loki_process_dropped_lines_total: 'dropped',
  loki_write_dropped_entries_total: 'dropped',
  loki_write_sent_entries_total: 'sent',
  loki_write_batch_retries_total: 'retries',
};

export const LABELS: Record<Counter, string> = {
  received: 'Lines received', parseErrors: 'Parse errors', dropped: 'Lines dropped', sent: 'Lines sent', retries: 'Batch retries',
};

/** Counters by component id; the series of one counter (reasons, hosts) are added up. */
export function parseMetrics(text: string): Record<string, Counters> {
  const out: Record<string, Counters> = {};
  for (const line of text.split('\n')) {
    const found = /^(\w+)\{(.*)\} (\S+)/.exec(line);
    const counter = found && METRICS[found[1]];
    const id = counter && /(?:^|,)component_id="([^"]*)"/.exec(found[2])?.[1];
    const value = Number(found?.[3]);
    if (!counter || !id || !Number.isFinite(value)) continue;
    const entry = (out[id] ??= {});
    entry[counter] = (entry[counter] ?? 0) + value;
  }
  return out;
}

/** Dropped lines of loki.process by component id and reason. */
export type Reasons = Record<string, Record<string, number>>;

export function parseReasons(text: string): Reasons {
  const out: Reasons = {};
  for (const line of text.split('\n')) {
    const found = /^loki_process_dropped_lines_total\{(.*)\} (\S+)/.exec(line);
    const id = found && /(?:^|,)component_id="([^"]*)"/.exec(found[1])?.[1];
    const reason = found && /(?:^|,)reason="((?:[^"\\]|\\.)*)"/.exec(found[1])?.[1];
    const value = Number(found?.[2]);
    if (!id || reason === undefined || reason === null || !Number.isFinite(value)) continue;
    const entry = (out[id] ??= {});
    const name = reason.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));
    entry[name] = (entry[name] ?? 0) + value;
  }
  return out;
}

export interface Sample {
  time: number;
  counters: Record<string, Counters>;
  reasons?: Reasons;
}

/** Lines per second between two samples: of a source what it received, of an output what it sent. */
export function rate(id: string, before: Sample | undefined, now: Sample | undefined): number | undefined {
  const a = before?.counters[id];
  const b = now?.counters[id];
  const from = a?.sent ?? a?.received;
  const to = b?.sent ?? b?.received;
  // A smaller value means that Alloy restarted between the samples.
  if (from === undefined || to === undefined || to < from || now!.time <= before!.time) return undefined;
  return ((to - from) * 1000) / (now!.time - before!.time);
}
