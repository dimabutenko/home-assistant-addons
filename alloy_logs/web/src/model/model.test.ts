import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentData, StageData } from './api.ts';
import { diffLines } from './diff.ts';
import { openElement } from './edit.ts';
import { componentEdges } from './graph.ts';
import { GAP, LEAF_HEIGHT, PADDING, layoutChain } from './layout.ts';
import { MatchStage, UnknownStage, createStage, literal } from './stage.ts';

let next = 0;
function stage(type: string, args: Record<string, string> = {}, stages: StageData[] = []): StageData {
  return {
    type, comment: '', commentStart: 0, line: 1, start: next++, end: next, raw: '', stages,
    args: Object.entries(args).map(([name, raw]) => ({ name, raw, start: 0, end: 0, nameStart: 0 })),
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
    ({ id, name: id, label: '', comment: '', commentStart: 0, line: 1, start: 0, end: 0, raw: '', stages: [], args: [], rules: [], refs, file: 'a.alloy' });
  const edges = componentEdges([
    component('source', [
      { target: 'process', export: 'receiver', attr: 'forward_to' },
      { target: 'relabel', export: 'rules', attr: 'relabel_rules' },
    ]),
  ]);
  assert.deepEqual(edges.map((e) => [e.source, e.target, e.data]), [['source', 'process', true], ['relabel', 'source', false]]);
});

/** The element whose text is `code` in `source`, with the byte offsets the backend would send. */
function element(source: string, code: string, comment = '') {
  const bytes = (to: number) => Buffer.byteLength(source.slice(0, to));
  const at = source.indexOf(code);
  let from = source.lastIndexOf('\n', at) + 1;
  for (let i = comment ? comment.split('\n').length : 0; i > 0; i--) from = source.lastIndexOf('\n', from - 2) + 1;
  return { comment, commentStart: bytes(from), start: bytes(at), end: bytes(at + code.length) };
}

const CODE = 'stage.replace {\n    expression = `ы`\n\n    replace    = "я"\n  }';
const FILE = `// ключ\nloki.process "p" {\n  // old\n  ${CODE}\n  stage.cri {}\n}\n`;

test('edit: untouched fields give the same bytes', () => {
  for (const eol of ['\n', '\r\n']) {
    for (const bom of ['', '\ufeff']) {
      const source = bom + FILE.replaceAll('\n', eol);
      const draft = openElement(source, element(source, CODE.replaceAll('\n', eol), 'old'));
      assert.equal(draft.fields.code, 'stage.replace {\n  expression = `ы`\n\n  replace    = "я"\n}');
      assert.equal(draft.build({ ...draft.fields }), source);
    }
  }
});

test('edit: code and comment replace only their own ranges', () => {
  for (const eol of ['\n', '\r\n']) {
    const source = FILE.replaceAll('\n', eol);
    const draft = openElement(source, element(source, CODE.replaceAll('\n', eol), 'old'));
    const code = draft.fields.code.replace('"я"', '"z"');
    assert.equal(draft.build({ ...draft.fields, code }), source.replace('"я"', '"z"'));
    assert.equal(draft.build({ ...draft.fields, comment: 'new\n\nмир\n' }),
      source.replace(`  // old${eol}`, ['  // new', '  //', '  // мир', ''].join(eol)));
    assert.equal(draft.build({ ...draft.fields, comment: '' }), source.replace(`  // old${eol}`, ''));
  }
});

test('edit: a new comment, tabs, a byte order mark', () => {
  const source = 'a {\n\tstage.cri {\n\t}\n}\n';
  const draft = openElement(source, element(source, 'stage.cri {\n\t}'));
  assert.equal(draft.fields.code, 'stage.cri {\n}');
  assert.equal(draft.build({ ...draft.fields, comment: 'why' }), 'a {\n\t// why\n\tstage.cri {\n\t}\n}\n');
  const marked = '\ufeffa "b" {}\n';
  const first = openElement(marked, element(marked, 'a "b" {}'));
  assert.equal(first.commentEditable, true);
  assert.equal(first.build({ ...first.fields, comment: 'why' }), '\ufeff// why\na "b" {}\n');
});

test('edit: a multi-line string that is indented less than the block stays as it is', () => {
  const code = 'stage.template {\n    template = `a\nb`\n  }';
  const source = `p {\n  ${code}\n}\n`;
  const draft = openElement(source, element(source, code));
  assert.equal(draft.fields.code, code);
  assert.equal(draft.build({ ...draft.fields, code: code.replace('a\n', 'c\n') }), source.replace('a\n', 'c\n'));
});

test('edit: an element on a shared line has no comment field', () => {
  const source = '// c\nloki.process "p" { stage.cri {} }\n';
  const draft = openElement(source, { ...element(source, 'stage.cri {}'), commentStart: 5 });
  assert.equal(draft.commentEditable, false);
  assert.equal(draft.build({ comment: 'x', code: 'stage.docker {}' }), source.replace('stage.cri', 'stage.docker'));
});

test('diff: changed lines with their context', () => {
  const before = Array.from({ length: 20 }, (_, i) => `l${i + 1}`).join('\n');
  const after = before.replace('l3\n', 'x\n').replace('l15\n', 'l15\ny\n');
  const lines = diffLines(before, after, 1).map((l) => l.kind + l.text);
  assert.deepEqual(lines, ['@line 2', ' l2', '-l3', '+x', ' l4', '@line 15', ' l15', '+y', ' l16']);
  assert.deepEqual(diffLines(before, before), []);
});

test('edit: an element at the very start of the file', () => {
  const source = 'a {}\nb {}\n';
  const draft = openElement(source, element(source, 'a {}'));
  assert.equal(draft.build({ ...draft.fields, comment: 'why' }), '// why\n' + source);
});
