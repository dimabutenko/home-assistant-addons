// The rates of the lines of the pipeline graph, from the stream of GET api/v0/web/graph: every window Alloy sends, per
// component and data type, how much it passed on and, for some components, to which targets.
import type { ComponentEdge } from './graph.ts';

export interface StreamRate {
  componentID: string;
  /** Absent or empty: to every component that reads from this one. */
  targetComponentIDs?: string[] | null;
  /** Per second, over the window. */
  rate: number;
  type: string;
}

// A data type that is not listed counts lines too (loki_log, otel_log).
const UNITS: Record<string, string> = { target: ' targets', prometheus_metric: ' samples', otel_metric: ' metrics', otel_trace: ' spans' };

/**
 * The text of every line over which something passed, by the id of the line. A line of log entries takes what its source
 * sent on; a dashed line takes discovered targets only, and a line of relabel rules nothing: rules are not passed along.
 */
export function lineRates(links: ComponentEdge[], stream: StreamRate[]): Map<string, string> {
  const texts = new Map<string, string>();
  for (const link of links) {
    if (link.attr === 'relabel_rules') continue;
    const byUnit = new Map<string, number>();
    for (const item of stream) {
      if (item.componentID !== link.source || !(item.rate > 0) || (item.type === 'target') === link.data) continue;
      if (item.targetComponentIDs?.length && !item.targetComponentIDs.includes(link.target)) continue;
      const unit = UNITS[item.type] ?? '';
      byUnit.set(unit, (byUnit.get(unit) ?? 0) + item.rate);
    }
    if (byUnit.size) texts.set(link.id, [...byUnit].map(([unit, rate]) => `${rate.toFixed(1)}${unit}/s`).join(', '));
  }
  return texts;
}
