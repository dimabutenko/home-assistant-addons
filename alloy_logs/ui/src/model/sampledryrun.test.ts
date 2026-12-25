import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StageData } from './api.ts';
import { filterChoices, finalEntry, joined, pairedCounts, sampleLines, stageCounts, tileCounts, triedViews } from './sampledryrun.ts';
import type { SampleStatus, SampleStep } from './sampledryrun.ts';
import type { Captured } from './capture.ts';

const stage = (start: number, stages: StageData[] = [], raw = `stage.s${start} {}`, type = stages.length ? 'match' : 's') =>
  ({ start, stages, raw, type, args: [] }) as unknown as StageData;
const step = (change: Partial<SampleStep> = {}): SampleStep =>
  ({ reached: [0, 1], changed: [], dropped: [], joined: [], unmatched: [], ...change });
const numbers = (s: SampleStep) => tileCounts(s).map(({ count, now }) => [count, now]);
const status = (state: SampleStatus['state'], steps: SampleStep[]): SampleStatus =>
  ({ state, steps, error: '', done: 0, total: 0, peakRss: 0, durationMs: 0 });

test('sample dry run: the counts of the stages, inside a match too', () => {
  const stages = [stage(1), stage(2, [stage(3), stage(4)]), stage(5)];
  const counts = stageCounts(stages, status('done', [
    step({ changed: [1] }), step({ unmatched: [0], steps: [step({ reached: [1], dropped: [1] })] }),
  ]));
  assert.deepEqual(numbers(counts.get(1)!), [['reached', 2], ['changed', 1]]);
  assert.deepEqual(numbers(counts.get(2)!), [['reached', 2], ['unmatched', 1]]);
  assert.deepEqual(numbers(counts.get(3)!), [['reached', 1], ['dropped', 1]]);
  // No step in a finished run: no line came to the stage.
  assert.deepEqual(numbers(counts.get(4)!), []);
  assert.deepEqual(numbers(counts.get(5)!), []);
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

test('sample dry run: the numbers of the run before, paired by the text of the stages', () => {
  const inside = (keys: number[], texts: string[]) => keys.map((k, i) => stage(k, [], texts[i]));
  const old = [stage(1, [], 'a'), stage(2, inside([3, 4], ['b', 'a'])), stage(5, [], 'c')];
  // A stage in front, the inside of the match the same, the last stage edited.
  const now = [stage(10, [], 'new'), stage(11, [], 'a'), stage(12, inside([13, 14], ['b', '  a'])), stage(15, [], 'c2')];
  const counts = new Map([1, 2, 3, 4, 5].map((k) => [k, step({ changed: [k] })]));
  const paired = pairedCounts(now, old, counts);
  assert.deepEqual([...paired].map(([k, s]) => [k, s.changed[0]]).sort(), [[11, 1], [12, 2], [13, 3], [14, 4]]);
  // A change inside a match: its own text in the file is stale, the match has no numbers, its other stages have.
  const edited = [stage(1, [], 'a'), stage(2, [...inside([3], ['b']), stage(-1, [], 'd')])];
  assert.deepEqual([...pairedCounts(edited, old, counts).keys()].sort(), [1, 3]);
});

test('sample dry run: the numbers of a tile beside those before, and the final entry of a line', () => {
  assert.deepEqual(tileCounts(step({ dropped: [1] }), step({ changed: [0, 1] })), [
    { count: 'reached', now: 2 }, { count: 'changed', now: 0, was: 2 }, { count: 'dropped', now: 1, was: 0 },
  ]);
  const entry = { timestamp: 't', line: 'x', labels: {}, metadata: {} };
  assert.equal(finalEntry({ input: entry, steps: [], peakRss: 0, durationMs: 0 }), entry);
  assert.equal(finalEntry({ input: entry, steps: [{ ...entry, line: 'y' }], peakRss: 0, durationMs: 0 })?.line, 'y');
  assert.equal(finalEntry({ input: entry, steps: [{ dropped: true }], peakRss: 0, durationMs: 0 }), undefined);
});
