import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StageData } from './api.ts';
import { filterChoices, joined, sampleLines, stageCounts, tileCounts, triedViews } from './sampledryrun.ts';
import type { SampleStatus, SampleStep } from './sampledryrun.ts';
import type { Captured } from './capture.ts';

const stage = (start: number, stages: StageData[] = []) => ({ start, stages, args: [] }) as unknown as StageData;
const step = (change: Partial<SampleStep> = {}): SampleStep =>
  ({ reached: [0, 1], changed: [], dropped: [], joined: [], unmatched: [], ...change });
const status = (state: SampleStatus['state'], steps: SampleStep[]): SampleStatus =>
  ({ state, steps, error: '', done: 0, total: 0, peakRss: 0, durationMs: 0 });

test('sample dry run: the counts of the stages, inside a match too', () => {
  const stages = [stage(1), stage(2, [stage(3), stage(4)]), stage(5)];
  const counts = stageCounts(stages, status('done', [
    step({ changed: [1] }), step({ unmatched: [0], steps: [step({ reached: [1], dropped: [1] })] }),
  ]));
  assert.deepEqual(tileCounts(counts.get(1)!), [['reached', 2], ['changed', 1]]);
  assert.deepEqual(tileCounts(counts.get(2)!), [['reached', 2], ['unmatched', 1]]);
  assert.deepEqual(tileCounts(counts.get(3)!), [['reached', 1], ['dropped', 1]]);
  // No step in a finished run: no line came to the stage.
  assert.deepEqual(tileCounts(counts.get(4)!), []);
  assert.deepEqual(tileCounts(counts.get(5)!), []);
  assert.equal(joined(counts), false);
});

test('sample dry run: a stage that a running or stopped run did not try has no counts and no view', () => {
  const stages = [stage(1), stage(2)];
  const counts = stageCounts(stages, status('cancelled', [step({ joined: [1] })]));
  assert.deepEqual([...counts.keys()], [1]);
  assert.equal(joined(counts), true);
  const view = { status: 'skipped' as const, fields: [] };
  assert.deepEqual([...triedViews(new Map([[1, view], [2, view]]), counts).keys()], [1]);
});

test('sample dry run: the filter by a label of the selectors', () => {
  const lines: Captured[] = [{ line: 'a', labels: { c: 'x', d: '1' } }, { line: 'b', labels: { c: 'y' } }, { line: 'c', labels: { c: 'x' } }];
  assert.deepEqual(filterChoices(['c', 'e'], lines), [{ name: 'c', value: 'x', count: 2 }, { name: 'c', value: 'y', count: 1 }]);
  assert.deepEqual(sampleLines(lines, { name: 'c', value: 'x' }).map((l) => l.line), ['a', 'c']);
  assert.equal(sampleLines(lines, undefined), lines);
  assert.equal(sampleLines(lines, { name: 'c', value: 'gone' }), lines);
});
