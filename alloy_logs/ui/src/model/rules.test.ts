import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentData, NodeData } from './api.ts';
import { locate, openChain, placeBeside } from './chain.ts';
import type { Item, Result } from './chain.ts';
import { draft, emptyOrigin, originOf } from './draft.ts';
import { RULE_CHAIN, Rule } from './rule.ts';
import { node } from './testing.ts';

const create = (data: NodeData) => new Rule(data);

function open(source: string) {
  // `node` finds the first block of a kind: the ones in front are renamed, which keeps the offsets.
  const rules = [...source.matchAll(/^[ \t]*rule \{/gm)]
    .map((m) => node(source.slice(0, m.index).replaceAll('rule {', 'RULE {') + source.slice(m.index), 'rule {'));
  const component = { ...node(source, 'loki.relabel'), name: 'loki.relabel', rules, stages: [] } as unknown as ComponentData;
  return openChain(source, component, RULE_CHAIN);
}

function tree(result: Result): Item[] {
  assert.ok('tree' in result, 'reason' in result ? result.reason : '');
  return result.tree;
}

const FILE = [
  'loki.relabel "s" {',
  '  forward_to = []',
  '',
  '  // Первое.',
  '  rule {',
  '    action = "drop" // why',
  '    regex  = "я"',
  '  }',
  '',
  '  rule {',
  '    target_label = "host"',
  '    replacement  = "b"',
  '  }',
  '}',
  '',
].join('\n');
const FIRST = '  // Первое.\n  rule {\n    action = "drop" // why\n    regex  = "я"\n  }\n';
const SECOND = '  rule {\n    target_label = "host"\n    replacement  = "b"\n  }\n';

test('rules: a moved rule takes its comment, moved back gives the original bytes', () => {
  for (const eol of ['\n', '\r\n']) {
    const source = FILE.replaceAll('\n', eol);
    const chain = open(source);
    const [first, second] = chain.tree.map((i) => i.key);
    const moved = tree(chain.move(chain.tree, first, placeBeside(chain.tree, first, second, true)!));
    assert.equal(chain.build(moved), FILE.replace(`${FIRST}\n${SECOND}`, `${SECOND}\n${FIRST}`).replaceAll('\n', eol));
    assert.equal(chain.build(tree(chain.move(moved, first, placeBeside(moved, first, second, false)!))), source);
  }
});

test('rules: a drop on itself or on its own place changes nothing', () => {
  const chain = open(FILE);
  const [first, second] = chain.tree.map((i) => i.key);
  assert.equal(placeBeside(chain.tree, first, first, true), undefined);
  assert.equal(tree(chain.move(chain.tree, first, placeBeside(chain.tree, first, second, false)!)), chain.tree);
});

test('rules: copy and delete of the copy', () => {
  for (const eol of ['\n', '\r\n']) {
    const source = FILE.replaceAll('\n', eol);
    const chain = open(source);
    const copy = chain.copy(chain.tree, chain.tree[0].key);
    const copied = tree(copy);
    assert.equal(chain.build(copied), FILE.replace(FIRST, `${FIRST}\n${FIRST}`).replaceAll('\n', eol));
    assert.ok('tree' in copy);
    assert.equal(chain.build(tree(chain.remove(copied, copy.key))), source);
    assert.equal(create(chain.blocks(copied)[1]).summary(), '~ я');
  }
});

test('rules: a copy is changed in the form and keeps its comments', () => {
  const chain = open(FILE);
  const origin = originOf(FILE, chain.blocks(chain.tree)[0]);
  assert.equal(origin.code, 'rule {\n  action = "drop" // why\n  regex  = "я"\n}');
  const values = create(chain.blocks(chain.tree)[0]).values();
  const added = draft(origin, create, { comment: 'New.', values: { ...values, regex: { text: 'z', expression: false } } }, '  ');
  assert.equal(added.code, 'rule {\n  action = "drop" // why\n  regex  = "z"\n}');
  assert.equal(create({ ...chain.blocks(chain.tree)[0], args: added.args! }).summary(), '~ z');
});

test('rules: a new rule uses the indent step of the file, also in a component without rules', () => {
  const source = 'loki.relabel "s" {\n  forward_to = []\n}\n';
  const chain = open(source);
  const values = { action: { text: 'labeldrop', expression: false }, regex: { text: 'x', expression: false } };
  const added = draft(emptyOrigin('rule'), create, { comment: 'Why.', values }, chain.unit);
  const result = chain.add(chain.tree, { parent: null, index: 0, side: 'after' }, added);
  assert.equal(chain.build(tree(result)),
    'loki.relabel "s" {\n  forward_to = []\n  // Why.\n  rule {\n    action = "labeldrop"\n    regex  = "x"\n  }\n}\n');
  assert.ok('tree' in result);
  assert.equal(chain.build(tree(chain.remove(result.tree, result.key))), source);
  assert.equal(locate(result.tree, result.key)!.item.added, added);
});

test('rules: delete', () => {
  const chain = open(FILE);
  assert.equal(chain.build(tree(chain.remove(chain.tree, chain.tree[0].key))), FILE.replace(`${FIRST}\n`, ''));
  const none = tree(chain.remove(tree(chain.remove(chain.tree, chain.tree[0].key)), chain.tree[1].key));
  assert.equal(chain.build(none), 'loki.relabel "s" {\n  forward_to = []\n}\n');
});
