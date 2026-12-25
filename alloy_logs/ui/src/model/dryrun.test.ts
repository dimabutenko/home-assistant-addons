import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NodeData } from './api.ts';
import { changes, componentText, cost, inputLabels, sourceNames } from './dryrun.ts';

const rule = (sources: string) =>
  ({ raw: `rule { source_labels = ${sources} }`, args: [{ name: 'source_labels', raw: sources }] }) as unknown as NodeData;

test('dry run: the text holds every rule', () => {
  assert.equal(componentText({ name: 'loki.relabel', label: 's' }, [rule('["a"]'), rule('["b"]')]),
    'loki.relabel "s" {\nrule { source_labels = ["a"] }\nrule { source_labels = ["b"] }\n}\n');
});

test('dry run: the inputs are the literal source labels', () => {
  assert.deepEqual(sourceNames([rule('["__a", "job"]'), rule('["job", "b"]'), rule('sys.env("X")')]), ['__a', 'job', 'b']);
});

test('dry run: an empty value or name is no label', () => {
  assert.deepEqual(inputLabels([['a', '1'], ['b', ''], [' ', 'x'], ['a', '2']]), { a: '2' });
});

test('dry run: what a rule changed', () => {
  assert.deepEqual(changes({ a: '1', b: '2', c: '3' }, { a: '1', b: '9', d: '4' }), [
    { name: 'a', value: '1', kind: 'same' },
    { name: 'b', value: '9', kind: 'changed', old: '2' },
    { name: 'c', value: '3', kind: 'removed' },
    { name: 'd', value: '4', kind: 'added' },
  ]);
});

test('dry run: cost', () => {
  assert.equal(cost({ steps: [], durationMs: 1234, peakRss: 125 * 2 ** 20 }), '1.2 s, peak memory 125 MiB');
  assert.equal(cost({ steps: [], durationMs: 500, peakRss: 0 }), '0.5 s, peak memory not measured');
});
