import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentData, StageData } from './api.ts';
import { componentEdges } from './graph.ts';
import { GAP, LEAF_HEIGHT, PADDING, layoutChain } from './layout.ts';
import { MatchStage, UnknownStage, createStage, literal } from './stage.ts';

let next = 0;
function stage(type: string, args: Record<string, string> = {}, stages: StageData[] = []): StageData {
  return {
    type, comment: '', line: 1, start: next++, end: next, raw: '', stages,
    args: Object.entries(args).map(([name, raw]) => ({ name, raw, start: 0, end: 0 })),
  };
}

test('literal values', () => {
  assert.equal(literal('`a\\nb`'), 'a\\nb');
  assert.equal(literal('"{b=\\"2\\"}"'), '{b="2"}');
  assert.equal(literal('{\n  site = "home",\n}'), '{ site = "home", }');
});

test('stage classes', () => {
  const match = createStage(stage('match', { selector: '`{a="1"}`', action: '"drop"' }, [stage('drop')]));
  assert.ok(match instanceof MatchStage);
  assert.equal(match.summary(), '{a="1"}  → drop');
  assert.ok(match.children[0] instanceof UnknownStage);
  assert.equal(createStage(stage('replace', { expression: '"x"' })).summary(), 'x');
});

test('layout keeps order and encloses nested chains', () => {
  const inner = stage('match', { selector: '"{}"' }, [stage('labels'), stage('output')]);
  const { boxes, links } = layoutChain([stage('match', {}, [inner]), stage('replace')].map(createStage));
  const [outer, frame, first, second, last] = boxes;
  assert.equal(frame.parentId, outer.id);
  assert.equal(first.parentId, frame.id);
  assert.equal(second.y, first.y + LEAF_HEIGHT + GAP);
  assert.ok(second.y + second.height + PADDING <= frame.height);
  assert.ok(frame.y + frame.height + PADDING <= outer.height);
  assert.equal(last.y, outer.height + GAP);
  assert.ok(first.width < frame.width && frame.width < outer.width);
  assert.deepEqual(links.map((l) => [l.source, l.target]), [[first.id, second.id], [outer.id, last.id]]);
});

test('edges: data flows to receivers, other exports point at the user', () => {
  const component = (id: string, refs: ComponentData['refs']) =>
    ({ id, name: id, label: '', comment: '', line: 1, raw: '', stages: [], refs, file: 'a.alloy' });
  const edges = componentEdges([
    component('source', [
      { target: 'process', export: 'receiver', attr: 'forward_to' },
      { target: 'relabel', export: 'rules', attr: 'relabel_rules' },
    ]),
  ]);
  assert.deepEqual(edges.map((e) => [e.source, e.target, e.data]), [['source', 'process', true], ['relabel', 'source', false]]);
});
