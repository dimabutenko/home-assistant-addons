import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BlockData, PipelineData, StageData } from './api.ts';
import { openChain } from './chain.ts';
import type { Item, Result } from './chain.ts';
import { createComponent } from './component.ts';
import {
  addParam, asFile, fromFile, headerParams, holds, normalized, placeChanges, removeParam, rewritten, usesOf, written,
} from './definition.ts';
import { STAGE_CHAIN } from './stage.ts';
import { file, node } from './testing.ts';

const TEXT = `// title: App
// param: containers Containers
// param: noisy Noisy

stage.match {
  selector = "\${containers}"

  stage.decolorize {}
}

// if: noisy
stage.sampling {
  rate = 0.5
}

stage.slot "own" {}
`;

/** The stage which starts with `raw` in the text, as the backend would send it. */
function stage(source: string, type: string, raw: string, stages: StageData[] = [], label?: string): StageData {
  return { ...node(source.slice(source.indexOf(raw)), raw.split(' {')[0]), type, stages, label, ...at(source, raw) };
}

function at(source: string, raw: string) {
  const start = Buffer.byteLength(source.slice(0, source.indexOf(raw)));
  return { start, end: start + Buffer.byteLength(raw), commentStart: start, raw };
}

const MATCH = 'stage.match {\n  selector = "${containers}"\n\n  stage.decolorize {}\n}';
const SAMPLING = 'stage.sampling {\n  rate = 0.5\n}';
const SLOT = 'stage.slot "own" {}';

function definition(): BlockData {
  const comment = Buffer.byteLength(TEXT.slice(0, TEXT.indexOf('// if:')));
  return {
    name: 'blocks/app.stages', hash: 'h', source: TEXT, title: 'App', params: [], slots: ['own'],
    stages: [
      stage(TEXT, 'match', MATCH, [stage(TEXT, 'decolorize', 'stage.decolorize {}')]),
      { ...stage(TEXT, 'sampling', SAMPLING), comment: 'if: noisy', commentStart: comment },
      stage(TEXT, 'slot', SLOT, [], 'own'),
    ],
  };
}

function open() {
  const made = asFile(definition(), 'v1');
  const component = createComponent(made.components[0]);
  assert.equal(component.chain, STAGE_CHAIN);
  return openChain(made.source, made.components[0], STAGE_CHAIN);
}

const done = (result: Result): Item[] => {
  if ('reason' in result) assert.fail(result.reason);
  return result.tree;
};

test('a definition as a file gives its text back', () => {
  const chain = open();
  assert.equal(fromFile(chain.build(chain.tree)), TEXT);
});

test('stages of a definition are added, removed and moved; the header stays', () => {
  const chain = open();
  const [match, sampling, slot] = chain.tree;
  const added = done(chain.add(chain.tree, { parent: null, index: 0, side: 'before' }, { comment: '', code: 'stage.cri {}' }));
  assert.ok(fromFile(chain.build(added)).startsWith(TEXT.slice(0, TEXT.indexOf('stage.match')) + 'stage.cri {}\n\nstage.match {'));

  const without = fromFile(chain.build(done(chain.remove(chain.tree, sampling.key))));
  assert.equal(without, TEXT.replace(`// if: noisy\n${SAMPLING}\n\n`, ''));

  const moved = fromFile(chain.build(done(chain.move(chain.tree, sampling.key, { parent: null, index: 0, side: 'before' }))));
  assert.ok(moved.indexOf('// if: noisy') < moved.indexOf('stage.match'));
  assert.ok(moved.startsWith('// title: App\n'));

  const inner = fromFile(chain.build(done(chain.remove(chain.tree, match.children[0].key))));
  assert.ok(!inner.includes('stage.decolorize'));
  // The stage.slot of a definition is a stage which holds nothing.
  assert.equal(STAGE_CHAIN.holds(slot.data!), false);
});

test('a header without a blank line behind it gets one', () => {
  assert.equal(normalized('// title: T\nstage.cri {}'), '// title: T\n\nstage.cri {}\n');
  assert.equal(normalized(TEXT), TEXT);
});

test('parameters of the header are listed, added and removed', () => {
  assert.deepEqual(headerParams(TEXT), [{ name: 'containers', label: 'Containers' }, { name: 'noisy', label: 'Noisy' }]);
  const added = addParam(TEXT, 'max', 'Most lines');
  assert.ok(added.includes('// param: noisy Noisy\n// param: max Most lines\n\nstage.match'));
  assert.equal(holds(TEXT, 'containers'), true);
  assert.equal(holds(TEXT, 'noisy'), false);

  const fixed = removeParam(TEXT, 'containers', '`{a="b"}`');
  assert.ok(fixed.includes('selector = `{a="b"}`'));
  assert.ok(!fixed.includes('param: containers'));
  const always = removeParam(TEXT, 'noisy', '""');
  assert.ok(!always.includes('if: noisy') && always.includes(SAMPLING) && !always.includes('param: noisy'));
  assert.equal(removeParam('stage.output {\n  source = "a_${p}"\n}\n', 'p', '"x\\"y"'),
    'stage.output {\n  source = "a_x\\"y"\n}\n');
});

test('a typed value is written as a string unless it is another literal', () => {
  assert.deepEqual(['5', 'true', '"a b"', '`x`', 'a b', '{app="x"}'].map(written),
    ['5', 'true', '"a b"', '`x`', '"a b"', '"{app=\\"x\\"}"']);
});

const PROCESS = `loki.process "p" {
  // first
  stage.use "app" {
    containers = "a" // kept
    noisy      = true

    slot "own" {
      stage.decolorize {}
    }
  }

  stage.match {
    selector = "{x=\\"y\\"}"

    stage.use "app" {
      containers = "b"
    }
  }
}
`;

function pipeline(): PipelineData {
  const made = file('p.alloy', PROCESS);
  const use = (raw: string): StageData => {
    const data = node(PROCESS.slice(PROCESS.indexOf(raw)), 'stage.use "app"');
    const shift = Buffer.byteLength(PROCESS.slice(0, PROCESS.indexOf(raw)));
    // The backend lists the attributes only.
    const args = data.args.filter((a) => a.name === 'containers' || a.name === 'noisy')
      .map((a) => ({ ...a, start: a.start + shift, end: a.end + shift, nameStart: a.nameStart + shift }));
    return { ...data, ...at(PROCESS, raw), args, type: 'use', label: 'app', stages: [] };
  };
  const first = use(PROCESS.slice(PROCESS.indexOf('stage.use'), PROCESS.indexOf('\n\n  stage.match')));
  const second = use('stage.use "app" {\n      containers = "b"\n    }');
  const match = { type: 'match', args: [], stages: [second] } as unknown as StageData;
  made.components[0].stages = [first, match];
  return { files: [made], stale: false, editable: true };
}

test('the places of a block are found, those inside a match too', () => {
  assert.deepEqual(usesOf(pipeline(), 'app').map((u) => [u.component, u.data.args.map((a) => a.raw)]),
    [['p', ['"a"', 'true']], ['p', ['"b"']]]);
  assert.deepEqual(usesOf(pipeline(), 'other'), []);
});

test('places get a new value and lose a removed one', () => {
  const uses = usesOf(pipeline(), 'app');
  const texts = uses.map((use) => rewritten(use.file, use.data, new Set(['noisy']), [['max_lines', '64']], '  '));
  assert.equal(texts[1], 'stage.use "app" {\n  containers = "b"\n  max_lines  = 64\n}');
  const [change] = placeChanges(uses, texts);
  assert.equal(change.content, PROCESS
    .replace('containers = "a" // kept\n    noisy      = true\n', 'containers = "a" // kept\n    max_lines  = 64\n')
    .replace('containers = "b"\n', 'containers = "b"\n      max_lines  = 64\n'));
});

test('a place without attributes gets its first one', () => {
  const source = 'loki.process "p" {\n  stage.use "app" {}\n}\n';
  const data = { ...node(source, 'stage.use "app"'), type: 'use', label: 'app', stages: [], args: [] } as StageData;
  assert.equal(rewritten(file('p.alloy', source), data, new Set(), [['a', '1']], '  '), 'stage.use "app" {\n  a = 1\n}');
});

test('a removed block leaves its stages in every place', () => {
  const uses = usesOf(pipeline(), 'app');
  const [change] = placeChanges(uses, ['stage.cri {}\n\nstage.decolorize {}', 'stage.output {\n  source = `a\nb`\n}']);
  assert.ok(change.content!.includes('  // first\n  stage.cri {}\n\n  stage.decolorize {}\n'));
  // A line of a raw string is part of its value.
  assert.ok(change.content!.includes('    stage.output {\n      source = `a\nb`\n    }\n'));
});
