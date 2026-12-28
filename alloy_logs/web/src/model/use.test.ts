import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BlockData, ComponentData, SlotData, StageData } from './api.ts';
import { openChain } from './chain.ts';
import type { Item, Result } from './chain.ts';
import { definitionOf, draftStage, STAGE_CHAIN, UseStage, createStage, stageWith, useOrigin } from './stage.ts';
import { draft } from './draft.ts';
import { BoolField, NumberField, RegexField, SelectorField, StringField } from './fields.ts';
import { complete, startForm } from './settings.ts';
import { writeBlock } from './write.ts';
import { detached, expandBody, ownArgs, parts, placeError, readExpansion } from './use.ts';

const bytes = (text: string) => Buffer.byteLength(text);

/** The stage whose text is `raw`, as the backend would send it. */
function stage(source: string, type: string, raw: string, stages: StageData[] = [], more: Partial<StageData> = {}): StageData {
  const at = source.indexOf(raw);
  assert.ok(at >= 0, raw);
  const start = bytes(source.slice(0, at));
  return { type, comment: '', commentStart: start, line: 1, start, end: start + bytes(raw), raw, args: [], stages, ...more };
}

const slot = (source: string, name: string, raw: string, stages: StageData[] = []): SlotData =>
  ({ ...stage(source, 'slot', raw, stages), name });

/** A process with the top-level `stages` of `source`. */
function open(source: string, stages: StageData[], offered: string[] = []) {
  const component = {
    ...stage(source, 'process', source.trimEnd()), id: 'loki.process.p', name: 'loki.process', label: 'p', stages, refs: [], rules: [],
  } as unknown as ComponentData;
  return openChain(source, component, STAGE_CHAIN, (data) => ((data as StageData).type === 'use' ? offered : []));
}

const done = (result: Result): Item[] => {
  if ('reason' in result) assert.fail(result.reason);
  return result.tree;
};

const USE = 'stage.use "app" {\n    containers = "a"\n  }';
const SOURCE = `loki.process "p" {
  stage.cri {}

  // the app
  ${USE}

  stage.decolorize {}
}
`;
const stagesOf = (source: string, use = USE, slots: SlotData[] = []) => [
  stage(source, 'cri', 'stage.cri {}'),
  stage(source, 'use', use, [], { label: 'app', slots, comment: 'the app', commentStart: bytes(source.slice(0, source.indexOf('// the'))) }),
  stage(source, 'decolorize', 'stage.decolorize {}'),
];

test('a block moves and is deleted like any stage; undone gives the file back', () => {
  const chain = open(SOURCE, stagesOf(SOURCE), ['after']);
  const [cri, use] = chain.tree;
  assert.equal(chain.build(chain.tree), SOURCE);
  const moved = done(chain.move(chain.tree, use.key, { parent: null, index: 0, side: 'before' }));
  assert.ok(chain.build(moved).indexOf('stage.use') < chain.build(moved).indexOf('stage.cri'));
  assert.equal(chain.build(done(chain.move(moved, use.key, { parent: null, index: 1, side: 'after' }))), SOURCE);
  const removed = chain.build(done(chain.remove(chain.tree, use.key)));
  assert.equal(removed, 'loki.process "p" {\n  stage.cri {}\n\n  stage.decolorize {}\n}\n');
  assert.ok(chain.build(done(chain.remove(chain.tree, cri.key))).includes(USE));
});

test('a slot which the file does not have is written with its first stage and taken away with its last', () => {
  const chain = open(SOURCE, stagesOf(SOURCE), ['after']);
  const [, use] = chain.tree;
  const [free] = use.children;
  assert.equal(free.slot, 'after');
  const added = chain.add(chain.tree, { parent: free.key, index: 0, side: 'after' }, { comment: '', code: 'stage.docker {}' });
  const tree = done(added);
  assert.equal(chain.build(tree), SOURCE.replace(USE,
    'stage.use "app" {\n    containers = "a"\n    slot "after" {\n      stage.docker {}\n    }\n  }'));
  assert.equal(chain.text(tree, use.key), 'stage.use "app" {\n  containers = "a"\n  slot "after" {\n    stage.docker {}\n  }\n}');
  assert.equal(chain.build(done(chain.remove(tree, (added as { key: number }).key))), SOURCE);
  const shown = createStage(chain.blocks(tree)[1] as StageData) as UseStage;
  assert.deepEqual(shown.data.slots?.map((s) => [s.name, s.stages.length]), [['after', 1]]);
});

test('own stages of a written slot are edited, moved and removed', () => {
  const own = 'slot "after" {\n      stage.docker {}\n      stage.cri {}\n    }';
  const use = `stage.use "app" {\n    ${own}\n  }`;
  const source = SOURCE.replace(USE, use);
  const docker = stage(source, 'docker', 'stage.docker {}');
  const second = { ...stage(source.slice(source.indexOf('stage.docker')), 'cri', 'stage.cri {}') };
  const shift = bytes(source.slice(0, source.indexOf('stage.docker')));
  second.start += shift;
  second.end += shift;
  second.commentStart += shift;
  const chain = open(source, stagesOf(source, use, [slot(source, 'after', own, [docker, second])]), ['after']);
  const [written] = chain.tree[1].children;
  assert.equal(chain.tree[1].children.length, 1);
  const [a, b] = written.children;
  const moved = done(chain.move(chain.tree, b.key, { parent: written.key, index: 0, side: 'before' }));
  assert.equal(chain.build(moved), source.replace('stage.docker {}\n      stage.cri {}', 'stage.cri {}\n      stage.docker {}'));
  const edited = chain.build(done(chain.replace(chain.tree, a.key, [{ comment: '', code: 'stage.json {}' }])));
  assert.equal(edited, source.replace('stage.docker', 'stage.json'));
});

test('one place is sent alone and its stages are read from the answer', () => {
  const body = JSON.parse(expandBody('a.alloy', 'stage.use "app" {}'));
  assert.equal(body.files[0].content, 'loki.process "place" {\nstage.use "app" {}\n}\n');
  const text = 'stage.decolorize {}\n// drops\nstage.match {\n\tselector = `{a="b"}`\n\tstage.drop {\n\t\texpression = "x }"\n\t}\n}\nstage.cri {}';
  const def = (line: number) => ({ file: 'blocks/app.stages', line });
  const expansion = readExpansion({
    files: { 'a.alloy': `loki.process "place" {\n${text}\n}\n` },
    stages: { 'a.alloy': [
      { line: 2, endLine: 2, from: def(4) }, { line: 4, endLine: 9, from: def(8) }, { line: 6, endLine: 8, from: def(10) },
      { line: 10, endLine: 10, from: { file: 'a.alloy', line: 2 } },
    ] },
  }, 'a.alloy');
  assert.equal(expansion.text, text);
  assert.deepEqual(expansion.stages.map((s) => [s.data.type, s.depth, s.data.comment]),
    [['decolorize', 0, ''], ['match', 0, 'drops'], ['drop', 1, ''], ['cri', 0, '']]);
  assert.equal(createStage(expansion.stages[1].data).summary(), '{a="b"}');
  assert.equal(createStage(expansion.stages[2].data).dropReason(), 'drop_stage');

  const by = detached(expansion, expansion.stages, 'the app');
  assert.deepEqual(by.map((a) => [a.comment, a.code.split('\n')[0]]),
    [['the app', 'stage.decolorize {}'], ['', '// drops'], ['', 'stage.cri {}']]);
  assert.equal(by.map((a) => a.code).join('\n'), text);

  const definition = { name: 'blocks/app.stages', stages: [
    { type: 'slot', label: 'first', line: 3, stages: [] },
    { type: 'decolorize', line: 4, stages: [] },
    { type: 'match', line: 8, stages: [{ type: 'slot', label: 'inner', line: 9, stages: [] }] },
  ] } as unknown as BlockData;
  assert.deepEqual(parts(definition, expansion.stages, ['other']).map((p) => ('slot' in p ? `${p.slot} ${p.depth}` : p.stage.data.type)),
    ['first 0', 'decolorize', 'match', 'inner 1', 'drop', 'other 0']);
});

test('detach puts the expansion in the place of a block, and undone gives the file back', () => {
  const chain = open(SOURCE, stagesOf(SOURCE));
  const [, use] = chain.tree;
  const tree = done(chain.replace(chain.tree, use.key,
    [{ comment: 'the app', code: 'stage.json {}' }, { comment: '', code: 'stage.logfmt {}' }]));
  assert.equal(chain.build(tree), SOURCE.replace(USE, 'stage.json {}\n\n  stage.logfmt {}'));
  assert.equal(chain.build(chain.tree), SOURCE);
});

test('the attributes of a block itself, not of its inner blocks', () => {
  const args = ownArgs('stage.drop {\n  // a = 1\n  source = ["a",\n    "b"] // why\n  older_than = "1h"\n  x {\n    y = 2\n  }\n}');
  assert.deepEqual(args.map((a) => [a.name, a.raw]), [['source', '["a",\n    "b"]'], ['older_than', '"1h"']]);
  assert.equal(ownArgs('stage.limit { drop = true }')[0].raw, 'true');
});

test('a block has its title and its values', () => {
  const definition = { name: 'blocks/app.stages', title: 'App log', stages: [], params: [{ name: 'containers', label: 'Containers' }] } as unknown as BlockData;
  const data = { type: 'use', label: 'app', stages: [], args: [{ name: 'containers', raw: '`{a="b"}`' }] } as unknown as StageData;
  const shown = stageWith([definition], data) as UseStage;
  assert.deepEqual([shown.title, shown.summary()], ['App log', 'Containers: {a="b"}']);
  assert.equal(definitionOf([definition], 'other'), undefined);
  assert.equal(createStage(data).title, 'app');
});

test('a block inside stage.match has its definition', () => {
  const definition = { name: 'blocks/app.stages', title: 'App log', stages: [], params: [] } as unknown as BlockData;
  const use = { type: 'use', label: 'app', stages: [], args: [] } as unknown as StageData;
  const match = (stages: StageData[]) => ({ type: 'match', stages, args: [] }) as unknown as StageData;
  const nested = stageWith([definition], match([match([use])])).children[0].children[0] as UseStage;
  assert.equal(nested.definition, definition);
  assert.deepEqual([nested.title, nested.hasForm], ['App log', true]);
});

test('an error of one place has no position in the sent text', () => {
  assert.equal(placeError('a.alloy:2: unknown block "x"', 'a.alloy'), 'unknown block "x"');
  assert.equal(placeError('blocks/x.stages:4: bad (used in a.alloy:2)', 'a.alloy'), 'blocks/x.stages:4: bad');
});

/** A stage of a definition with one attribute, `name = "${param}"` or as `raw`. */
const filling = (type: string, name: string, raw: string, stages: StageData[] = []): StageData => ({
  type, comment: '', commentStart: 0, line: 1, start: 0, end: 1, raw: '', stages,
  args: [{ name, raw, start: 2, end: 3, nameStart: 1 }],
});
const param = (name: string, more: Partial<BlockData['params'][number]> = {}) =>
  ({ name, label: name.toUpperCase(), required: false, switch: false, ...more });
const DEFINITION: BlockData = {
  name: 'blocks/app.stages', hash: 'h', source: '', title: 'App', slots: [],
  params: [param('containers', { required: true }), param('first'), param('lines'), param('level'), param('mask', { switch: true })],
  stages: [filling('match', 'selector', '"${containers}"', [
    filling('multiline', 'firstline', '`${first}`'),
    filling('multiline', 'max_lines', '"${lines}"'),
    filling('static_labels', 'values', '{detected_level = "${level}"}'),
  ])],
};

/** A place with these attributes, each on a line of its own. */
function place(attributes: [string, string][]) {
  const raw = `stage.use "app" {\n${attributes.map(([n, v]) => `  ${n} = ${v}\n`).join('')}}`;
  const args = attributes.map(([name, value]) => {
    const nameStart = bytes(raw.slice(0, raw.indexOf(`  ${name} = `) + 2));
    const start = nameStart + bytes(`${name} = `);
    return { name, raw: value, nameStart, start, end: start + bytes(value) };
  });
  const block = new UseStage(
    { type: 'use', label: 'app', comment: '', commentStart: 0, line: 1, start: 0, end: bytes(raw), raw, args, stages: [] }, DEFINITION);
  return { raw, block };
}

test('a parameter has the input of the attribute it fills, else a text', () => {
  const { block } = place([]);
  assert.deepEqual(block.fields.map((f) => [f.label, f.constructor, f.required]), [
    ['CONTAINERS', SelectorField, true], ['FIRST', RegexField, false], ['LINES', NumberField, false],
    ['LEVEL', StringField, false], ['MASK', BoolField, false],
  ]);
  assert.ok(block.hasForm);
  assert.ok(!new UseStage(block.data).hasForm);
  assert.ok(!new UseStage(block.data, { ...DEFINITION, error: 'broken' }).hasForm);
});

test('the form of a place rewrites only what changed; an empty value removes the attribute', () => {
  const { raw, block } = place([['containers', '`{a="1"}`'], ['lines', '64'], ['level', '"warn"'], ['mask', 'true']]);
  const values = block.values();
  assert.equal(writeBlock(raw, block, { comment: '', values }), raw);
  const off = { text: 'false', expression: false };
  assert.equal(writeBlock(raw, block, { comment: '', values: { ...values, level: undefined, mask: off } }),
    raw.replace('  level = "warn"\n', '').replace('true', 'false'));
  assert.equal(
    writeBlock(raw, block, { comment: '', values: { ...values, containers: { text: '{a="2"}', expression: false },
      lines: { text: '9', expression: false }, first: { text: '^\\d', expression: false } } }),
    raw.replace('a="1"', 'a="2"').replace('64', '9').replace('mask = true\n', 'mask = true\n  first = "^\\\\d"\n'));
});

test('a new place is written from its form; a required value is asked for', () => {
  const origin = useOrigin('app');
  const fresh = draftStage('use', origin, [DEFINITION]) as UseStage;
  assert.equal(fresh.definition, DEFINITION);
  assert.ok(!complete(fresh, startForm(fresh, fresh.values())));
  const values = { containers: { text: '{a="1"}', expression: false }, mask: { text: 'true', expression: false } };
  const added = draft(origin, () => fresh, { comment: '', values }, '  ');
  assert.equal(added.code, 'stage.use "app" {\n  containers = "{a=\\"1\\"}"\n  mask       = true\n}');
});
