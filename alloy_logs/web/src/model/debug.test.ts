import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { StageData } from './api.ts';
import {
  chainOf, difference, ending, flatRows, labelRows, labelText, mergeEntries, nextMarked, nextStage, ruleGroups, ruleText,
  lineGroups, stageRows, table, walk, walkRules,
} from './debug.ts';
import type { DebugPath, Entry, Message, RuleStep } from './debug.ts';

const stage = (type: string, stages: StageData[] = []): StageData =>
  ({ type, stages, comment: '', commentStart: 0, line: 1, start: 0, end: 0, raw: '', args: [] });

// 1 regex, 2 match (2.1 match (2.1.1 replace), 2.2 labels), 3 drop
const rows = stageRows([
  stage('regex'),
  stage('match', [stage('match', [stage('replace')]), stage('labels')]),
  stage('drop'),
]);

const entry = (last: string, more: Partial<Entry> = {}): Entry =>
  ({ id: 1, time: '', line: '', last, incomplete: false, steps: 1, at: 1000, arrived: true, ...more });
const running = { running: true, ended: 0, now: 10_000, settleMs: 5000 };

const input: Message = {
  gen: 1, id: 1, n: 0, stage: '0', time: 't', line: 'a=1', labels: { job: 'x' }, meta: {}, extracted: { job: 'x' },
};
const messages = (...steps: (string | [string, Partial<Message>])[]): Message[] => [input, ...steps.map((s, i) => {
  const [at, more] = typeof s === 'string' ? [s, {}] : s;
  return { gen: 1, id: 1, n: i + 1, stage: at, ...more };
})];
const statuses = (list: Message[], last: string) =>
  Object.fromEntries([...walk(rows, list, ending(entry(last), rows, running))].map(([path, step]) => [path, step.status]));

test('rows are numbered by their position', () => {
  assert.deepEqual(flatRows(rows).map((r) => `${r.path}:${r.depth}`), ['1:0', '2:0', '2.1:1', '2.1.1:2', '2.2:1', '3:0']);
});

test('the stage after the last reported one', () => {
  assert.equal(nextStage(rows, '0'), '1');
  assert.equal(nextStage(rows, '1'), '2.1.1');
  assert.equal(nextStage(rows, '2.1.1'), '2.1');
  assert.equal(nextStage(rows, '2.1'), '2.2');
  assert.equal(nextStage(rows, '2'), '3');
  assert.equal(nextStage(rows, '3'), '');
});

test('endings', () => {
  assert.deepEqual(ending(entry('3'), rows, running), { kind: 'out' });
  assert.deepEqual(ending(entry('1', { into: 7 }), rows, running), { kind: 'joined', into: 7 });
  assert.deepEqual(ending(entry('1', { incomplete: true }), rows, running), { kind: 'incomplete' });
  assert.deepEqual(ending(entry('1', { at: 9000 }), rows, running), { kind: 'running' });
  assert.deepEqual(ending(entry('1'), rows, running), { kind: 'dropped', stage: '2.1.1' });
  assert.deepEqual(ending(entry('2'), rows, running), { kind: 'dropped', stage: '3' });
  const stopped = { ...running, running: false, ended: 7000 };
  assert.deepEqual(ending(entry('1', { at: 3000 }), rows, stopped), { kind: 'incomplete' });
  assert.deepEqual(ending(entry('1', { at: 1000 }), rows, stopped), { kind: 'dropped', stage: '2.1.1' });
  assert.deepEqual(ending(entry('0'), stageRows([]), running), { kind: 'out' });
});

test('a skipped match skips its inner stages', () => {
  assert.deepEqual(statuses(messages('1', '2', '3'), '3'), {
    0: 'input', 1: 'passed', 2: 'skipped', '2.1': 'skipped', '2.1.1': 'skipped', '2.2': 'skipped', 3: 'passed',
  });
});

test('folding: a match covers its inner messages', () => {
  const list = messages(
    ['1', { extracted: { job: 'x', a: '1' } }], ['2.1.1', { line: 'a=2' }], '2.1', ['2.2', { labels: { job: 'x', a: '1' } }], '2', '3');
  const steps = walk(rows, list, { kind: 'out' });
  assert.deepEqual([...steps.values()].map((s) => s.status),
    ['input', 'changed', 'entered', 'entered', 'changed', 'changed', 'passed']);
  assert.equal(steps.get('2')!.before!.line, 'a=1');
  assert.equal(steps.get('2')!.after!.line, 'a=2');
  assert.deepEqual(steps.get('2')!.after!.labels, { job: 'x', a: '1' });
  assert.deepEqual(steps.get('3')!.before, steps.get('3')!.after);
});

test('a line dropped at the top, inside a match and in a nested one', () => {
  assert.deepEqual(statuses(messages('1', '2'), '2'),
    { 0: 'input', 1: 'passed', 2: 'skipped', '2.1': 'skipped', '2.1.1': 'skipped', '2.2': 'skipped', 3: 'dropped' });
  assert.deepEqual(statuses(messages('1', '2.1.1', '2.1'), '2.1'),
    { 0: 'input', 1: 'passed', 2: 'entered', '2.1': 'entered', '2.1.1': 'passed', '2.2': 'dropped', 3: 'not reached' });
  assert.deepEqual(statuses(messages('1'), '1'),
    { 0: 'input', 1: 'passed', 2: 'entered', '2.1': 'entered', '2.1.1': 'dropped', '2.2': 'not reached', 3: 'not reached' });
  const dropped = walk(rows, messages(['1', { line: 'b' }]), { kind: 'dropped', stage: '2.1.1' }).get('2.1.1')!;
  assert.equal(dropped.before!.line, 'b');
  assert.equal(dropped.after, undefined);
});

test('a joined line ends at its stage', () => {
  assert.equal(statuses(messages(['1', { into: 7 }]), '1')['1'], 'joined');
});

test('the difference of two lines', () => {
  assert.deepEqual(difference('password=abc ok', 'password=*** ok'), { head: 'password=', before: 'abc', after: '***', tail: ' ok' });
  assert.deepEqual(difference('aaa', 'aa'), { head: 'aa', before: 'a', after: '', tail: '' });
  assert.deepEqual(difference('x 😀 y', 'x 😁 y'), { head: 'x ', before: '😀', after: '😁', tail: ' y' });
});

test('the table of a step', () => {
  const steps = walk(rows, messages(['1', { labels: { level: 'info' }, extracted: { job: 'x', n: 2 } }]), { kind: 'running' });
  assert.deepEqual(table(steps.get('1')!).map((r) => [r.group, r.name, r.before, r.after, r.changed]), [
    ['labels', 'job', 'x', undefined, true],
    ['labels', 'level', undefined, 'info', true],
    ['extracted', 'job', 'x', 'x', false],
    ['extracted', 'n', undefined, '2', true],
    ['time', 'time', 't', 't', false],
  ]);
  assert.ok(table(steps.get('0')!).every((r) => !r.changed && r.before === r.after));
  assert.deepEqual(table({ status: 'not reached' }), []);
});

test('the line of the hit stays after it has left the recorder', () => {
  const line = (id: number, more: Partial<Entry> = {}) => entry('1', { id, ...more });
  const old = [line(1), line(2), line(3)];
  const ids = (list: Entry[]) => list.map((e) => e.id);
  assert.deepEqual(ids(mergeEntries(old, [line(4)], 3, 1)), [1, 3, 4]);
  assert.deepEqual(ids(mergeEntries(old, [], 3)), [3]);
  assert.equal(mergeEntries(old, [line(2, { bp: true })], 1)[1].bp, true);
});

test('the next marked line is a newer one', () => {
  const list = [1, 2, 3, 4].map((id) => entry('1', { id, bp: id % 2 === 0 }));
  assert.equal(nextMarked(list, undefined)?.id, 2);
  assert.equal(nextMarked(list, 2)?.id, 4);
  assert.equal(nextMarked(list, 3)?.id, 4);
  assert.equal(nextMarked(list, 4), undefined);
});

const path: DebugPath = {
  sources: ['loki.source.api.push', 'loki.source.syslog.net'],
  components: [
    { component: 'loki.source.api.push', rulesOf: 'loki.relabel.in', rules: ['a', 'b'] },
    { component: 'loki.source.syslog.net', rulesOf: 'loki.relabel.sys', rules: ['c', 'd'] },
    { component: 'loki.relabel.a', rules: ['e'] },
    { component: 'loki.relabel.b', rules: ['f', 'g'], unknown: 2, error: 'why' },
  ],
  chains: [
    ['loki.source.api.push', 'loki.relabel.a'],
    ['loki.source.api.push', 'loki.relabel.b'],
    ['loki.source.syslog.net'],
  ],
  ends: [],
};
const step = (component: string, rule: number, labels: Record<string, string>, dropped?: boolean): RuleStep =>
  ({ component, rule, labels, dropped });
const api = 'loki.source.api.push';
const walked = (line: Parameters<typeof walkRules>[2], steps: RuleStep[]) =>
  walkRules(path, ruleGroups(path, [chainOf(path, line, steps)]), line, steps);
const ruleStatuses = (map: ReturnType<typeof walked>) => [...map].map(([id, s]) => `${id} ${s.status}`);

test('a line without steps: dropped by a rule, not arrived', () => {
  const lost = (more: Partial<Entry> = {}) => entry('', { arrived: false, steps: 0, ...more });
  const dropped = { component: api, rule: 2 };
  assert.deepEqual(ending(lost({ dropped }), rows, running), { kind: 'ruled', ...dropped });
  assert.deepEqual(ending(lost({ at: 9000 }), rows, running), { kind: 'running' });
  assert.deepEqual(ending(lost(), rows, running), { kind: 'unarrived' });
  const stopped = { ...running, running: false, ended: 7000 };
  assert.deepEqual(ending(lost({ at: 3000 }), rows, stopped), { kind: 'incomplete' });
  assert.deepEqual(ending(lost(), rows, stopped), { kind: 'unarrived' });
  assert.equal(walk(rows, [], { kind: 'unarrived' }).get('0')!.status, 'not reached');
});

test('the groups of the chain of a line', () => {
  const line = { source: api };
  assert.deepEqual(chainOf(path, line, [step('loki.relabel.b', 1, {})]), path.chains[1]);
  assert.deepEqual(chainOf(path, { ...line, dropped: { component: 'loki.relabel.b', rule: 1 } }), path.chains[1]);
  assert.deepEqual(chainOf(path, {}), []);
  assert.deepEqual(ruleGroups(path, [path.chains[1]]).map((g) => [g.component, g.holder, g.rows.map((r) => r.id)]), [
    [api, 'loki.relabel.in', [`${api}#1`, `${api}#2`]],
    ['loki.relabel.b', 'loki.relabel.b', ['loki.relabel.b#1', 'loki.relabel.b#2']],
  ]);
});

test('through the rules: the __ labels stay behind at the source', () => {
  const map = walked({ source: api }, [
    step(api, 0, { __meta: 'm', job: 'x' }), step(api, 1, { __meta: 'm', job: 'x' }),
    step(api, 2, { __meta: 'm', job: 'y' }), step('loki.relabel.a', 1, { job: 'y' }),
  ]);
  assert.deepEqual(ruleStatuses(map),
    [`source read`, `${api}#1 passed`, `${api}#2 changed`, 'loki.relabel.a#1 passed']);
  assert.deepEqual(map.get('loki.relabel.a#1')!.before, { job: 'y' });
  assert.deepEqual(labelRows(map.get(`${api}#2`)!).map((r) => [r.name, r.before, r.after, r.changed]),
    [['__meta', 'm', 'm', false], ['job', 'x', 'y', true]]);
  assert.ok(labelRows(map.get('source')!).every((r) => !r.changed && r.before === r.after));
  assert.deepEqual(labelRows({ status: 'not reached' }), []);
});

test('a drop by a rule, which the syslog source ignores', () => {
  const dropped = walked({ source: api, dropped: { component: api, rule: 1 } },
    [step(api, 0, { a: '1' }), step(api, 1, { a: '1' }, true)]);
  assert.deepEqual([...dropped.values()].map((s) => s.status), ['read', 'dropped', 'not reached', 'not reached']);
  assert.equal(dropped.get(`${api}#1`)!.ignored, false);
  const syslog = 'loki.source.syslog.net';
  const ignored = walked({ source: syslog }, [step(syslog, 0, { a: '1' }), step(syslog, 1, { a: '1' }, true)]);
  assert.equal(ignored.get(`${syslog}#1`)!.ignored, true);
  assert.equal(ignored.get(`${syslog}#2`)!.status, 'not reached');
});

test('no rules applied, a rule which cannot be replayed, no message of the source', () => {
  const none = walked({ source: api, noRules: true }, [step(api, 0, { __a: '1' }), step('loki.relabel.a', 1, {})]);
  assert.deepEqual([...none.values()].map((s) => s.status), ['read', 'passed', 'skipped', 'skipped']);
  const unknown = walked({ source: api },
    [step(api, 0, {}), step(api, 1, {}), step(api, 2, {}), step('loki.relabel.b', 1, {})]);
  assert.equal(unknown.get('loki.relabel.b#2')!.status, 'unknown');
  const unseen = walkRules(path, ruleGroups(path, [path.chains[0]]), {}, []);
  assert.ok([...unseen.values()].every((s) => s.status === 'not reached'));
});

test('the text of a rule and of a label set', () => {
  assert.deepEqual(ruleText('rule {\n\t// why\n\tsource_labels = ["a"]\n\taction        = "drop"\n}'),
    { action: 'drop', body: 'source_labels = ["a"], action = "drop"' });
  assert.equal(ruleText('rule {\n\ttarget_label = "x"\n}').action, 'replace');
  assert.equal(labelText({ b: '2', a: 'say "x"' }), '{a="say \\"x\\"", b="2"}');
});

test('the single chain of view A: that of the line, without one what all chains have', () => {
  const names = (line: Parameters<typeof lineGroups>[1], steps: RuleStep[] = []) =>
    lineGroups(path, line, steps).map((g) => g.component);
  assert.deepEqual(names({ source: api }, [step('loki.relabel.b', 1, {})]), [api, 'loki.relabel.b']);
  assert.deepEqual(names({ source: 'loki.source.syslog.net' }), ['loki.source.syslog.net']);
  assert.deepEqual(names(undefined), []);
  assert.deepEqual(names({}), []);
  assert.deepEqual(lineGroups({ ...path, chains: [path.chains[0]] }, undefined).map((g) => g.component),
    [api, 'loki.relabel.a']);
});
