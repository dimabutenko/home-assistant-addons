import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describe } from './kinds.ts';
import { parseMetrics, parseReasons, rate } from './metrics.ts';

const TEXT = `# TYPE loki_write_sent_entries_total counter
loki_write_sent_entries_total{component_id="loki.write.default",component_path="/",host="a:1"} 10
loki_write_dropped_entries_total{component_id="loki.write.default",host="a:1",reason="rate_limited"} 2
loki_write_dropped_entries_total{component_id="loki.write.default",host="a:1",reason="stream_limited"} 3
loki_source_syslog_entries_total{component_id="loki.source.syslog.s",component_path="/"} 1.5e+06
go_goroutines{x="y"} 7
`;

test('metrics: counters per component, series added up', () => {
  assert.deepEqual(parseMetrics(TEXT), {
    'loki.write.default': { sent: 10, dropped: 5 },
    'loki.source.syslog.s': { received: 1500000 },
  });
});

test('metrics: rate between two samples', () => {
  const at = (time: number, received: number) => ({ time, counters: { a: { received } } });
  assert.equal(rate('a', at(0, 10), at(5000, 60)), 10);
  assert.equal(rate('a', at(0, 60), at(5000, 10)), undefined);
  assert.equal(rate('a', undefined, at(5000, 10)), undefined);
  assert.equal(rate('b', at(0, 10), at(5000, 60)), undefined);
});

test('kinds: known and unknown components', () => {
  assert.deepEqual(describe('loki.source.journal'), { kind: 'source', title: 'Journal Reader' });
  assert.deepEqual(describe('prometheus.exporter.unix'), { kind: 'other', title: 'prometheus.exporter.unix' });
});

test('metrics: dropped lines by reason', () => {
  const line = (reason: string, n: number) => `loki_process_dropped_lines_total{component_id="p",component_path="/",reason="${reason}"} ${n}`;
  assert.deepEqual(parseReasons([line('audit_bpf', 19), line('say \\"x\\"', 2)].join('\n')), { p: { audit_bpf: 19, 'say "x"': 2 } });
});
