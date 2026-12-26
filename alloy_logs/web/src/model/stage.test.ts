import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StageData } from './api.ts';
import { draft } from './draft.ts';
import { MapField, ListField, NumberListField } from './fields.ts';
import { formOf, startForm } from './settings.ts';
import type { Values } from './block.ts';
import { STAGES, createStage, draftStage, newOrigin } from './stage.ts';
import { node } from './testing.ts';
import { writeBlock } from './write.ts';
import { COMPONENT_TYPES, createComponent } from './component.ts';
import { Rule } from './rule.ts';

const value = (text: string) => ({ text, expression: false });
const added = (type: string, values: Values) => {
  const origin = newOrigin(type, values, '  ');
  return draft(origin, () => draftStage(type, origin), { comment: '', values }, '  ').code;
};
const saved = (type: string, source: string) => createStage({ ...node(source, `stage.${type}`), type, stages: [] } as StageData);

test('a new stage is written from the values of its form', () => {
  assert.equal(added('replace', { expression: value('a=(\\S+)'), replace: value('') }),
    'stage.replace {\n  expression = "a=(\\\\S+)"\n  replace    = ""\n}');
  assert.equal(added('labels', { values: value('level=, unit=name'), source_type: value('extracted') }),
    'stage.labels {\n  values = {level = "", unit = "name"}\n}');
});

test('a new match has an inner stage only when it keeps its lines', () => {
  assert.equal(added('match', { selector: value('{a="b"}') }),
    'stage.match {\n  selector = "{a=\\"b\\"}"\n\n  stage.label_drop {\n    values = ["name"]\n  }\n}');
  assert.equal(added('match', { selector: value('{a="b"}'), action: value('drop') }),
    'stage.match {\n  selector = "{a=\\"b\\"}"\n  action   = "drop"\n}');
});

test('a form changes only what was changed and keeps a raw string raw', () => {
  const source = 'stage.regex {\n  // keep me\n  expression = `(?P<a>\\S+)`\n}';
  const block = saved('regex', source);
  const values = { ...block.values(), expression: value('(?P<b>\\d+)') };
  assert.equal(writeBlock(source, block, { comment: '', values }), source.replace('(?P<a>\\S+)', '(?P<b>\\d+)'));
});

test('a list or map with one item per line stays so', () => {
  const object = '{\n    a   = "1",\n    bbb = "2",\n  }';
  assert.equal(new MapField('values', { hint: '' }).write(value('a=1, cc=3'), object), '{\n    a  = "1",\n    cc = "3",\n  }');
  assert.equal(new ListField('values', { hint: '' }).write(value('a, b'), '[\n    "a",\n  ]'), '[\n    "a",\n    "b",\n  ]');
});

test('a match that drops warns about its inner stages', () => {
  const source = 'stage.match {\n  selector = "{a=\\"b\\"}"\n}';
  const data = { ...node(source, 'stage.match'), type: 'match', stages: [{} as StageData] } as StageData;
  data.stages = [{ ...data, type: 'drop', stages: [] }];
  assert.ok(createStage(data).warnings({ action: value('drop') }).action);
});

test('a combination that Alloy rejects cannot be added', () => {
  const problems = (type: string, values: Values) => Object.keys(draftStage(type, newOrigin(type, {}, '  ')).validate(values));
  assert.deepEqual(problems('drop', {}), ['source']);
  assert.deepEqual(problems('drop', { value: value('a'), expression: value('b') }), ['value']);
  assert.deepEqual(problems('drop', { longer_than: value('8KiB') }), []);
  assert.deepEqual(problems('tenant', { label: value('a'), value: value('b') }), ['label']);
  assert.deepEqual(problems('limit', { rate: value('0.5'), burst: value('2'), by_label_name: value('a') }), ['drop']);
  assert.deepEqual(problems('sampling', { rate: value('1.5') }), ['rate']);
  assert.deepEqual(problems('sampling', { rate: value('0.25') }), []);
});

test('a new stage is written with its nested blocks', () => {
  const origin = newOrigin('truncate', {}, '  ');
  const form = startForm(draftStage('truncate', origin), {});
  assert.equal(form.children.rule.length, 1);
  form.children.rule[0].values = { limit: value('8KiB') };
  const stage = draft(origin, () => draftStage('truncate', origin), { comment: '', ...form }, '  ');
  assert.equal(stage.code, 'stage.truncate {\n  rule {\n    limit = "8KiB"\n  }\n}');
  assert.equal(stage.children?.rule.length, 1);
});

test('a nested block of a saved stage is changed and removed', () => {
  const source = 'stage.metrics {\n  metric.counter {\n    name   = "a"\n    action = "inc"\n  }\n}';
  const block = saved('metrics', source);
  const form = formOf(block);
  const [child] = form.children['metric.counter'];
  const changed = { ...child, values: { ...child.values, name: value('b') } };
  const write = (list: typeof form.children[string]) =>
    writeBlock(source, block, { comment: '', values: {}, children: { ...form.children, 'metric.counter': list } });
  assert.equal(write([changed]), source.replace('"a"', '"b"'));
  assert.equal(write([]), 'stage.metrics {\n}');
});

test('buckets are a list of numbers', () => {
  const field = new NumberListField('buckets', { hint: '' });
  assert.deepEqual(field.read('[0.5, 1, 10]'), value('0.5, 1, 10'));
  assert.equal(field.write(value('1,2.5')), '[1, 2.5]');
  assert.ok(field.check(value('1, a')));
});

test('every stage that is offered has a form', () => {
  for (const [type, d] of Object.entries(STAGES)) assert.equal(!!d.group, !!d.fields, type);
});

test('the reason under which a stage counts its dropped lines', () => {
  const reason = (type: string, body: string) => saved(type, `stage.${type} {\n${body}\n}`).dropReason();
  assert.equal(reason('drop', ''), 'drop_stage');
  assert.equal(reason('drop', '  drop_counter_reason = "audit_bpf"'), 'audit_bpf');
  assert.equal(reason('drop', '  drop_counter_reason = sys.env("R")'), undefined);
  assert.equal(reason('sampling', '  rate = 0.5'), 'sampling_stage');
  assert.equal(reason('match', '  selector = "{a=\\"b\\"}"'), undefined);
  assert.equal(reason('match', '  action = "drop"\n  drop_counter_reason = ""'), 'match_stage');
  assert.equal(reason('limit', '  drop = true'), 'ratelimit_drop_stage');
  assert.equal(reason('limit', '  rate = 1'), undefined);
});

test('every field of every stage type is in exactly one card', () => {
  for (const type of Object.keys(STAGES)) {
    const stage = draftStage(type, newOrigin(type, {}, '\t'));
    const grouped = stage.groups.flatMap((g) => g.fields.map((f) => f?.name));
    assert.deepEqual(grouped.sort(), stage.fields.map((f) => f.name).sort(), type);
  }
});

test('every field of every component type and of a rule is in exactly one card of its own', () => {
  const data = { id: '', label: '', comment: '', commentStart: 0, line: 0, start: 0, end: 0, raw: '', args: [], stages: [], refs: [], rules: [] };
  const blocks = [...COMPONENT_TYPES.map((name) => createComponent({ ...data, name })), new Rule(data)];
  for (const block of blocks) {
    const grouped = block.groups.flatMap((g) => g.fields.map((f) => f?.name));
    assert.deepEqual(grouped.sort(), block.fields.map((f) => f.name).sort(), block.title);
    assert.ok(block.groups.every((g) => g.title !== 'Settings'), block.title);
  }
});
