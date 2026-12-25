import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StageData } from './api.ts';
import { finalState, mark, pendingText, selectorNames, stageViews } from './stagedryrun.ts';

const stage = (start: number, type: string, stages: StageData[] = [], selector = '') =>
  ({ start, type, stages, args: selector ? [{ name: 'selector', raw: selector }] : [] }) as unknown as StageData;

const entry = (line: string, labels = {}) => ({ timestamp: 'T', line, labels, metadata: {}, extracted: labels });

test('stage dry run: the pending text of the component, in a file with other bytes around it', () => {
  const source = '// ы\nloki.process "a" {\n  x\n}\nloki.write "b" {}\n';
  const start = Buffer.byteLength('// ы\n');
  const end = start + Buffer.byteLength('loki.process "a" {\n  x\n}');
  assert.equal(pendingText(source, { start, end }, source), 'loki.process "a" {\n  x\n}');
  assert.equal(pendingText(source, { start, end }, source.replace('  x', '  я = 1\n  y')), 'loki.process "a" {\n  я = 1\n  y\n}');
});

test('stage dry run: the inputs are the labels of the selectors', () => {
  const inner = stage(2, 'match', [], '`{level="a,b=1", job!~"x"}`');
  const stages = [stage(1, 'match', [inner], '"{container_name=~\\".+\\"} |~ \\"^ DEBUG {x=1}\\""'), stage(3, 'drop')];
  assert.deepEqual(selectorNames(stages), ['container_name', 'level', 'job']);
});

test('stage dry run: what each stage did', () => {
  const stages = [
    stage(1, 'static_labels'), stage(2, 'match', [stage(3, 'output')]), stage(4, 'match', [stage(5, 'drop'), stage(6, 'output')]),
    stage(7, 'output'),
  ];
  const labels = { a: '1' };
  const views = stageViews(stages, {
    input: entry('x', {}), peakRss: 0, durationMs: 1,
    steps: [entry('x', labels), { ...entry('x', labels), unmatched: true }, { dropped: true, steps: [{ dropped: true }] }],
  });
  assert.deepEqual([...views].map(([key, view]) => [key, view.status]), [
    [1, 'changed'], [2, 'unmatched'], [3, 'skipped'], [4, 'dropped'], [5, 'dropped'], [6, 'skipped'], [7, 'skipped'],
  ]);
  assert.equal(mark(views.get(1)!), 'changed: labels, extracted');
  assert.deepEqual(views.get(5)!.before!.labels, labels);
  assert.equal(finalState(stages, views), undefined);
});

test('stage dry run: inside an entered match the first stage starts from what the match got', () => {
  const stages = [stage(1, 'match', [stage(2, 'output')]), stage(3, 'limit')];
  const views = stageViews(stages, {
    input: entry('x'), peakRss: 0, durationMs: 1,
    steps: [{ ...entry('y'), steps: [entry('y')] }, { ...entry('y'), unchecked: 'why' }],
  });
  assert.deepEqual(views.get(2)!.before, entry('x'));
  assert.deepEqual(views.get(2)!.fields, ['line']);
  assert.equal(views.get(3)!.status, 'unchecked');
  assert.equal(finalState(stages, views)!.line, 'y');
});
