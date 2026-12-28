import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { StageData } from './api.ts';
import { ending, stageRows, walk } from './debug.ts';
import type { Entry, Message, RuleGroup, RuleWalk } from './debug.ts';
import {
  CARD_HEIGHT, CARD_WIDTH, GAP, HEAD, PADDING, cardText, changes, counts, flowLayout, frameId, linePath, outputText, panels,
  pathNodes, reveal, rulePath, ruleStep, blockId, blockNodes, blockPath,
} from './debug-flow.ts';
import type { Box } from './debug-flow.ts';

const stage = (type: string, stages: StageData[] = []): StageData =>
  ({ type, stages, comment: '', commentStart: 0, line: 1, start: 0, end: 0, raw: '', args: [] });

// 1 regex, 2 match (2.1 match (2.1.1 replace), 2.2 labels), 3 drop
const rows = stageRows([
  stage('regex'),
  stage('match', [stage('match', [stage('replace')]), stage('labels')]),
  stage('drop'),
]);

const input: Message = {
  gen: 1, id: 1, n: 0, stage: '0', time: 't', line: 'a=1', labels: { job: 'x' }, meta: {}, extracted: { job: 'x' },
};
const messages = (...steps: (string | [string, Partial<Message>])[]): Message[] => [input, ...steps.map((s, i) => {
  const [at, more] = typeof s === 'string' ? [s, {}] : s;
  return { gen: 1, id: 1, n: i + 1, stage: at, ...more };
})];
const running = { running: true, ended: 0, now: 10_000, settleMs: 5000 };
const walked = (list: Message[], last: string) => {
  const entry: Entry = { id: 1, time: '', line: '', last, incomplete: false, steps: 1, at: 1000, arrived: true };
  return walk(rows, list, ending(entry, rows, running));
};

const box = (boxes: Box[], id: string) => boxes.find((b) => b.id === id)!;
const inside = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
const pairs = (links: { source: string; target: string }[]) => links.map((l) => `${l.source}>${l.target}`);

test('a closed match is one card of the chain', () => {
  const { boxes, links } = flowLayout(rows, new Set(), false);
  assert.deepEqual(boxes.map((b) => b.id), ['0', '1', '2', '3', 'out']);
  assert.ok(boxes.every((b) => !b.frame && b.width === CARD_WIDTH && b.height === CARD_HEIGHT && b.y === -CARD_HEIGHT / 2));
  assert.deepEqual(boxes.map((b) => b.x), [0, 1, 2, 3, 4].map((i) => i * (CARD_WIDTH + GAP)));
  assert.deepEqual(pairs(links), ['0>1', '1>2', '2>3', '3>out']);
});

test('nested frames, left to right', () => {
  const { boxes, links } = flowLayout(rows, new Set(['2', '2.1']), false);
  assert.deepEqual(boxes.map((b) => b.id), ['0', '1', '2', '2.1', '2.1.1', '2.2', '3', 'out']);
  assert.deepEqual(boxes.filter((b) => b.frame).map((b) => b.id), ['2', '2.1']);
  assert.ok(inside(box(boxes, '2.1.1'), box(boxes, '2.1')));
  assert.ok(inside(box(boxes, '2.1'), box(boxes, '2')));
  assert.ok(inside(box(boxes, '2.2'), box(boxes, '2')));
  // One middle line for all of them.
  assert.ok(boxes.every((b) => b.y + b.height / 2 === 0));
  assert.equal(box(boxes, '2.1').width, CARD_WIDTH + 2 * PADDING);
  assert.equal(box(boxes, '2.1').height, CARD_HEIGHT + 2 * HEAD);
  assert.equal(box(boxes, '2.2').x, box(boxes, '2.1').x + box(boxes, '2.1').width + GAP);
  assert.equal(box(boxes, '3').x, box(boxes, '2').x + box(boxes, '2').width + GAP);
  assert.deepEqual(pairs(links).sort(), ['0>1', '1>2', '2.1>2.2', '2>3', '3>out']);
});

test('nested frames, top to bottom', () => {
  const { boxes } = flowLayout(rows, new Set(['2', '2.1']), true);
  assert.ok(inside(box(boxes, '2.1.1'), box(boxes, '2.1')));
  assert.ok(inside(box(boxes, '2.1'), box(boxes, '2')));
  assert.ok(boxes.every((b) => b.x + b.width / 2 === 0));
  assert.equal(box(boxes, '2.1.1').y, box(boxes, '2.1').y + HEAD);
  assert.equal(box(boxes, '2.1').height, HEAD + CARD_HEIGHT + PADDING);
  assert.equal(box(boxes, '2.2').y, box(boxes, '2.1').y + box(boxes, '2.1').height + GAP);
  assert.equal(box(boxes, '3').y, box(boxes, '2').y + box(boxes, '2').height + GAP);
});

test('without stages the input leads to the output', () => {
  assert.deepEqual(pairs(flowLayout([], new Set(), false).links), ['0>out']);
});

test('what a stage did', () => {
  const steps = walked(messages(
    ['1', { extracted: { job: 'x', a: '1', b: '2' } }],
    ['2.1.1', { line: 'a=2' }], '2.1',
    ['2.2', { labels: { job: 'y', a: '1' } }], '2',
    ['3', { labels: {}, time: 'u', meta: { id: '7' } }],
  ), '3');
  assert.equal(changes(steps.get('1')!), '2 values extracted');
  assert.equal(changes(steps.get('2.1.1')!), 'line changed');
  assert.equal(changes(steps.get('2.2')!), '1 label added, 1 label changed');
  assert.equal(changes(steps.get('3')!), '2 labels removed, 1 metadata added, time changed');
  assert.equal(changes({ status: 'changed', before: steps.get('1')!.after, after: steps.get('1')!.after }), 'changed');
});

test('the texts of the cards of one line', () => {
  const walks = [walked(messages('1', '2', ['3', { line: 'b' }]), '3')];
  assert.deepEqual(['0', '1', '2', '3'].map((path) => cardText(path, walks).text), ['received', 'passed', 'skipped', 'line changed']);
  assert.deepEqual(cardText('1', []), { mark: '', text: '' });
});

test('the counts of several lines', () => {
  assert.equal(counts(['passed', 'changed', 'passed', 'dropped', 'passed']), '3 passed, 1 changed, 1 dropped');
  const walks = [walked(messages('1', '2', '3'), '3'), walked(messages('1', '2', ['3', { line: 'b' }]), '3'), walked(messages('1', '2'), '2')];
  assert.deepEqual(cardText('0', walks), { mark: 'count', text: '3 lines' });
  assert.deepEqual(cardText('3', walks), { mark: 'count', text: '1 passed, 1 changed, 1 dropped' });
  assert.equal(outputText([{ kind: 'out' }, { kind: 'out' }, { kind: 'dropped', stage: '3' }]).text, '2 of 3 out');
  assert.equal(outputText([{ kind: 'out' }]).text, 'out');
  assert.equal(outputText([{ kind: 'running' }]).text, 'not reached');
});

test('the path goes past a skipped match, not into it', () => {
  const { reached, faded } = linePath(rows, walked(messages('1', '2', '3'), '3'), true);
  assert.deepEqual([...reached], ['0', '1', '2', '3', 'out']);
  assert.deepEqual([...faded], ['2', '2.1', '2.1.1', '2.2']);
});

test('the path of a dropped line ends at its stage', () => {
  const nested = linePath(rows, walked(messages('1'), '1'), false);
  assert.deepEqual([...nested.reached], ['0', '1', '2', '2.1', '2.1.1']);
  assert.deepEqual([...nested.faded], ['2.2', '3', 'out']);
  const top = linePath(rows, walked(messages('1', '2'), '2'), false);
  assert.deepEqual([...top.reached], ['0', '1', '2', '3']);
  assert.ok(top.faded.has('out') && !top.faded.has('3'));
});

test('the panels of a step', () => {
  const steps = walked(messages(['1', { line: 'a=2', labels: { level: 'info' }, extracted: { job: 'y' } }]), '1');
  const { in: came, out } = panels(steps.get('1')!);
  assert.deepEqual(came.line, { head: 'a=', marked: '1', tail: '' });
  assert.equal(out!.line!.marked, '2');
  assert.deepEqual(came.groups.map((g) => g.name), ['labels', 'extracted', 'time']);
  assert.deepEqual(out!.groups[0].values, [
    { name: 'job', value: 'x', mark: 'removed' }, { name: 'level', value: 'info', mark: 'new' },
  ]);
  assert.deepEqual(out!.groups[1].values, [{ name: 'job', value: 'y', mark: 'was x' }]);

  const start = panels(steps.get('0')!);
  assert.equal(start.out, undefined);
  assert.equal(start.in.line!.head, 'a=1');
  assert.ok(start.in.groups.every((g) => g.values.every((v) => v.mark === '')));

  const dropped = panels(steps.get('2.1.1')!);
  assert.equal(dropped.out, undefined);
  assert.equal(dropped.in.line!.head, 'a=2');
  assert.deepEqual(panels({ status: 'not reached' }), { in: { groups: [] }, out: undefined });
});

test('the view moves only for a card outside of it', () => {
  assert.equal(reveal(100, 196, 600), 0);
  assert.equal(reveal(500, 196, 600), 202 - 500);
  assert.equal(reveal(-20, 196, 600), 202 + 20);
  // A frame larger than the view.
  assert.equal(reveal(40, 900, 600), 0);
  assert.equal(reveal(700, 900, 600), 16 - 700);
});

const groups: RuleGroup[] = [['loki.source.api.in', 2], ['loki.relabel.site', 1]].map(([component, n]) => ({
  component: component as string,
  holder: component as string,
  rows: Array.from({ length: n as number }, (_, i) =>
    ({ id: `${component}#${i + 1}`, component: component as string, rule: i + 1, raw: 'rule {}' })),
}));
const walkedRules = (...statuses: RuleWalk['status'][]) => new Map<string, RuleWalk>(
  ['source', 'loki.source.api.in#1', 'loki.source.api.in#2', 'loki.relabel.site#1']
    .map((id, i) => [id, { status: statuses[i] }]));

test('the source and a frame of rules per component come before the input', () => {
  const open = new Set(groups.map((g) => frameId(g.component)));
  const { boxes, links } = flowLayout([], open, false, pathNodes(groups));
  const frames = [frameId('loki.source.api.in'), frameId('loki.relabel.site')];
  assert.deepEqual(boxes.map((b) => b.id), [
    'source', frames[0], 'loki.source.api.in#1', 'loki.source.api.in#2', frames[1], 'loki.relabel.site#1', '0', 'out',
  ]);
  assert.deepEqual(pairs(links).sort(), [
    `source>${frames[0]}`, 'loki.source.api.in#1>loki.source.api.in#2', `${frames[0]}>${frames[1]}`, `${frames[1]}>0`, '0>out',
  ].sort());
  assert.equal(boxes[0].x, 0);
  // All on one middle line.
  for (const box of boxes) assert.equal(box.y + box.height / 2, 0);
});

test('the path through the rules of one line', () => {
  const site = frameId('loki.relabel.site');
  const dropped = rulePath(groups, walkedRules('read', 'dropped', 'not reached', 'not reached'));
  assert.deepEqual([...dropped.reached], ['source', frameId('loki.source.api.in'), 'loki.source.api.in#1']);
  assert.deepEqual([...dropped.faded], ['loki.source.api.in#2', site, 'loki.relabel.site#1']);
  // The source applied no rules: the line goes past them.
  const skipped = rulePath(groups, walkedRules('read', 'skipped', 'skipped', 'passed'));
  assert.ok(skipped.reached.has(frameId('loki.source.api.in')) && !skipped.reached.has('loki.source.api.in#2'));
  assert.ok(skipped.faded.has(frameId('loki.source.api.in')) && skipped.faded.has('loki.source.api.in#2'));
  assert.ok(skipped.reached.has(site) && !skipped.faded.has(site));
});

test('a step of the path in the panels', () => {
  const [before, after] = [{ a: '1' }, { a: '2' }];
  const read = panels(ruleStep({ status: 'read', after: before }, 'text'));
  assert.equal(read.out, undefined);
  assert.equal(read.in.line?.head, 'text');
  const changed = panels(ruleStep({ status: 'changed', before, after }, 'text'));
  assert.deepEqual(changed.out?.groups, [{ name: 'labels', values: [{ name: 'a', value: '2', mark: 'was 1' }] }]);
  assert.equal(panels(ruleStep({ status: 'dropped', before, after: before }, 'text')).out, undefined);
  assert.ok(panels(ruleStep({ status: 'dropped', before, after: before, ignored: true }, 'text')).out);
  assert.deepEqual(panels(ruleStep({ status: 'not reached' }, 'text')), { in: { groups: [] }, out: undefined });
});

test('a frame around the stages of every place of a block', () => {
  const places = [{ at: '2.1', stages: 2, title: 'In a match' }, { at: '3', stages: 1, title: 'Last' }];
  const [inner, last] = [blockId('2.1'), blockId('3')];
  const nodes = blockNodes(rows, places);
  assert.deepEqual(nodes.map((n) => n.path), ['1', '2', last]);
  assert.deepEqual(nodes[1].children.map((n) => n.path), [inner]);
  assert.deepEqual(nodes[1].children[0].children.map((n) => n.path), ['2.1', '2.2']);

  const { boxes, links } = flowLayout(nodes, new Set(['2', inner, last]), false);
  assert.deepEqual(boxes.filter((b) => b.frame).map((b) => b.id), ['2', inner, last]);
  assert.ok(pairs(links).includes('2.1>2.2') && pairs(links).includes(`2>${last}`));

  const path = { reached: new Set(['2.2']), faded: new Set(['2.1', '3']) };
  blockPath(path, nodes);
  assert.ok(path.reached.has(inner) && !path.faded.has(inner));
  assert.ok(path.faded.has(last) && !path.reached.has(last));
});
