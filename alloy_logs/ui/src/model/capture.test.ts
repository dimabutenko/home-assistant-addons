import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentData } from './api.ts';
import { labelRows, readStream, ruleSources } from './capture.ts';

const process = (line: string) => '[IN]: timestamp: 2026-12-25T10:00:00Z, entry: ' + line
  + ', labels: {host="h", job="a, b"}, structured_metadata: {}|;|';

test('the input of a loki.process, the output is ignored', () => {
  const out = '[OUT]: timestamp: 2026-12-25T10:00:00Z, entry: changed, labels: {}, structured_metadata: {}|;|';
  const { entries, rest } = readStream(process('a line, labels: {not="these"}') + out + '[IN]: timestamp: 2026');
  assert.deepEqual(entries, [{ line: 'a line, labels: {not="these"}', labels: { host: 'h', job: 'a, b' } }]);
  assert.equal(rest, '[IN]: timestamp: 2026');
});

test('the original labels of a source', () => {
  const journal = '[IN] New Log: TS="2026-12-25T10:00:00Z"\n  Message: "say \\"hi\\"\\t\\u00e9\\x01"\n  Labels:\n'
    + '  - Mapped:   {job="journal"}\n  - Original: {__journal__hostname="h", job="journal"}\n|;|';
  const syslog = '[IN] New Log: Format="rfc3164" TS="2026-12-25T10:00:00Z"\n  Message: "m"\n  Labels:\n'
    + '  - Mapped:   {}\n  - Original: {__syslog_message_hostname="r"}\n|;|';
  const dropped = '[IN] New Log: TS="2026-12-25T10:00:00Z"\n  Message: "x"\n  Labels:\n  - Dropped:  rule\n'
    + '  - Original: {a="b"}\n|;|';
  assert.deepEqual(readStream(journal + syslog + dropped).entries, [
    { line: 'say "hi"\té\x01', labels: { __journal__hostname: 'h', job: 'journal' } },
    { line: 'm', labels: { __syslog_message_hostname: 'r' } },
    { line: 'x', labels: { a: 'b' } },
  ]);
});

test('other messages give no entry', () => {
  assert.deepEqual(readStream('entry: x, labels: {}|;|[IN]: nonsense|;|').entries, []);
});

test('the sources that use rules', () => {
  const component = (name: string, label: string, target: string, exported: string) =>
    ({ id: `${name}.${label}`, name, refs: [{ target, export: exported, attr: 'x' }] }) as ComponentData;
  const all = [
    component('loki.source.syslog', 's', 'loki.relabel.r', 'rules'),
    component('loki.source.journal', 'j', 'loki.relabel.r', 'receiver'),
    component('loki.source.docker', 'd', 'loki.relabel.r', 'rules'),
  ];
  assert.deepEqual(ruleSources(all, 'loki.relabel.r'), ['loki.source.syslog.s']);
});

test('the label inputs of a captured entry', () => {
  assert.deepEqual(labelRows(['job', 'app'], { job: 'j', host: 'h' }), { values: { job: 'j', app: '' }, extra: [['host', 'h']] });
});
