import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentData, FileData } from './api.ts';
import { sizeProblem, saveBody } from './change.ts';
import { CREATABLE } from './component.ts';
import { NewComponent } from './create.ts';
import { node } from './testing.ts';

function file(name: string, source: string, ...ids: string[]): FileData {
  const list = ids.map((id) => {
    const dot = id.lastIndexOf('.');
    const [type, label] = [id.slice(0, dot), id.slice(dot + 1)];
    return { ...node(source, `${type} "${label}"`), id, name: type, label, stages: [], refs: [], rules: [] } as ComponentData;
  });
  return { name, source, hash: `hash of ${name}`, components: list };
}

const PLAIN = '// Журнал.\nloki.source.journal "j" {\n  forward_to = []\n}\n';
const WIRED = 'loki.source.syslog "s" {\r\n  forward_to    = []\r\n  relabel_rules = loki.relabel.old.rules\r\n'
  + '\r\n  listener {\r\n    address = "0.0.0.0:1514"\r\n  }\r\n}\r\n';
const MIXED = 'loki.source.api "a" {\n  forward_to    = []\n  relabel_rules = concat(loki.relabel.old.rules)\n}\n';
const OLD = 'loki.relabel "old" {\n  forward_to = []\n}\n';

const files = () => [
  file('10.alloy', PLAIN, 'loki.source.journal.j'), file('30.alloy', WIRED, 'loki.source.syslog.s'),
  file('40.alloy', MIXED, 'loki.source.api.a'), file('old.alloy', OLD, 'loki.relabel.old'),
];

const fresh = () => new NewComponent('loki.relabel', files());
const start = (component: NewComponent) => ({ comment: '', ...component.block.initial! });

test('label rules can be created', () => {
  assert.deepEqual(CREATABLE, [
    'discovery.docker', 'loki.process', 'loki.relabel', 'loki.source.api', 'loki.source.docker', 'loki.source.file',
    'loki.source.journal', 'loki.source.syslog', 'loki.write', 'local.file_match',
  ]);
  const component = fresh();
  assert.equal(component.block.title, 'Label Rules');
  assert.deepEqual(component.block.validate(component.block.initial!.values), {});
});

test('a label is an identifier that is free', () => {
  const component = fresh();
  assert.equal(component.labelProblem('new_1'), undefined);
  for (const bad of ['', '1a', 'a-b', 'a b', 'ключ']) assert.ok(component.labelProblem(bad), bad);
  assert.match(component.labelProblem('old')!, /old\.alloy/);
  const taken = new NewComponent('loki.relabel', [file('loki.relabel.x.alloy', '// empty\n')]);
  assert.match(taken.labelProblem('x')!, /already exists/);
});

test('an unconnected component is one new file', () => {
  const component = fresh();
  assert.deepEqual(component.changes('n', { ...start(component), comment: 'Новые.' }), [
    { name: 'loki.relabel.n.alloy', content: '// Новые.\nloki.relabel "n" {\n  forward_to = []\n}\n' },
  ]);
});

test('what a source can be connected to', () => {
  assert.deepEqual(fresh().sources(), [
    { id: 'loki.source.journal.j', from: undefined, blocked: undefined },
    { id: 'loki.source.syslog.s', from: 'loki.relabel.old', blocked: undefined },
    { id: 'loki.source.api.a', from: undefined, blocked: 'its relabel_rules is not a reference to one component' },
  ]);
});

test('a source without rules gets the attribute, the new file is first', () => {
  const component = fresh();
  const [created, source] = component.changes('n', start(component), 'loki.source.journal.j');
  assert.equal(created.name, 'loki.relabel.n.alloy');
  assert.equal(source.name, '10.alloy');
  assert.equal(source.content, PLAIN.replace('[]\n', '[]\n  relabel_rules = loki.relabel.n.rules\n'));
});

test('a source with rules changes only the reference', () => {
  const component = fresh();
  const changes = component.changes('n', start(component), 'loki.source.syslog.s');
  assert.equal(changes[1].content, WIRED.replace('loki.relabel.old.rules', 'loki.relabel.n.rules'));
  assert.deepEqual(JSON.parse(saveBody(changes)).files.map((f: { base?: string }) => f.base), [undefined, 'hash of 30.alloy']);
});

test('the size of all files together is limited', () => {
  const big = 'x'.repeat(400 * 1024);
  assert.equal(sizeProblem([{ name: 'a', content: big }, { name: 'b', content: big }]), undefined);
  assert.match(sizeProblem([{ name: 'a', content: big + big }])!, /512/);
  assert.match(sizeProblem(['a', 'b', 'c'].map((name) => ({ name, content: big })))!, /together/);
});
