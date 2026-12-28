import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentEdge } from './graph.ts';
import { lineRates } from './graph-rates.ts';
import { split } from './live.ts';

const link = (source: string, target: string, attr = 'forward_to', data = attr === 'forward_to'): ComponentEdge =>
  ({ id: `${source}>${target}:${attr}`, source, target, attr, data });

test('a source that forks to two targets has its rate on both lines', () => {
  const links = [link('a', 'b'), link('a', 'c'), link('b', 'd')];
  const rates = lineRates(links, [{ componentID: 'a', rate: 2, type: 'loki_log' }]);
  assert.deepEqual([...rates], [['a>b:forward_to', '2.0/s'], ['a>c:forward_to', '2.0/s']]);
});

test('named targets take the rate, the others none', () => {
  const rates = lineRates([link('a', 'b'), link('a', 'c')], [{ componentID: 'a', targetComponentIDs: ['c'], rate: 0.4, type: 'loki_log' }]);
  assert.deepEqual([...rates], [['a>c:forward_to', '0.4/s']]);
});

test('dashed lines count discovered targets only, lines of rules nothing', () => {
  const links = [link('d', 's', 'targets'), link('r', 's', 'relabel_rules')];
  const stream = [
    { componentID: 'd', rate: 1.2, type: 'target' },
    { componentID: 'd', rate: 5, type: 'loki_log' },
    { componentID: 'r', rate: 5, type: 'target' },
  ];
  assert.deepEqual([...lineRates(links, stream)], [['d>s:targets', '1.2 targets/s']]);
});

test('nothing passed: no text', () => {
  assert.equal(lineRates([link('a', 'b')], [{ componentID: 'a', rate: 0, type: 'loki_log' }]).size, 0);
});

test('the recorded answer of the patched Alloy (docs/tasks/90-check) gives the rate of every line', () => {
  const recorded = '[{"componentID":"loki.relabel.tag","targetComponentIDs":null,"type":"loki_log","rate":4},'
    + '{"componentID":"loki.process.half","targetComponentIDs":null,"type":"loki_log","rate":2},'
    + '{"componentID":"loki.source.api.push","targetComponentIDs":null,"type":"loki_log","rate":4}]|;|';
  const links = [
    link('loki.source.api.push', 'loki.relabel.tag'), link('loki.relabel.tag', 'loki.process.half'),
    link('loki.relabel.tag', 'loki.write.second'), link('loki.process.half', 'loki.write.first'),
  ];
  const rates = lineRates(links, JSON.parse(split(recorded).messages[0]));
  assert.deepEqual(links.map((l) => rates.get(l.id)), ['4.0/s', '4.0/s', '4.0/s', '2.0/s']);
});
