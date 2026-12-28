import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StageData } from './api.ts';
import {
  checkBody, checkPlaces, choiceProblem, definitionText, findPlaces, firstDifference, idOf, lostComments, parse, propose, replaced,
  useText,
} from './make.ts';
import type { Choices } from './make.ts';
import { ByteText } from './splice.ts';

// Made-up containers and lines. The stages as the backend sends them: comment apart, byte positions, nested ones inside.

/** The closing brace of the block which opens at or after `from`. */
function end(source: string, from: number): number {
  let depth = 0;
  for (let at = source.indexOf('{', from); ; at++) {
    if (source[at] === '"' || source[at] === '`') at = source.indexOf(source[at], at + 1);
    else if (source[at] === '/' && source[at + 1] === '/') at = source.indexOf('\n', at);
    else if (source[at] === '{') depth++;
    else if (source[at] === '}' && !--depth) return at + 1;
  }
}

function stages(source: string, from = 0, to = source.length): StageData[] {
  const out: StageData[] = [];
  const find = /^[ \t]*stage\.(\w+)/gm;
  find.lastIndex = from;
  for (let m = find.exec(source); m && m.index < to; m = find.exec(source)) {
    const start = m.index + m[0].indexOf('stage.');
    const stop = end(source, start);
    const bytes = Buffer.byteLength(source.slice(0, start));
    const raw = source.slice(start, stop);
    out.push({
      type: m[1], comment: '', commentStart: bytes, line: source.slice(0, start).split('\n').length, start: bytes,
      end: bytes + Buffer.byteLength(raw), raw, args: [], stages: m[1] === 'use' ? [] : stages(source, start + 6, stop - 1),
    });
    find.lastIndex = stop;
  }
  return out;
}

const process = (...inner: string[]) => `loki.process "p" {\n${inner.join('\n')}\n}\n`;

const app = (name: string, { first = '^\\d', level = 'warn', multiline = true, own = '', lines = 64 } = {}) => `  // ${name}
  stage.match {
    selector = \`{container_name="${name}"}\`

    stage.decolorize {}
${multiline ? `    // join
    stage.multiline {
      firstline = \`${first}\`
      max_lines = ${lines}
    }
` : ''}${own}
    stage.static_labels {
      values = {detected_level = "${level}"}
    }
  }`;

const read = (source: string) => (from: number, to: number) => new ByteText(source).text(from, to);

function found(source: string, ...positions: number[]) {
  const list = stages(source);
  return findPlaces(list, positions.map((i) => list[i].start), read(source));
}

const choices = (more: Partial<Choices> = {}): Choices => ({ title: 'App log', params: {}, slots: {}, ...more });

test('parse: comments, layout, the way a string is written and trailing commas do not count', () => {
  const one = parse('stage.a {\n  x = `a\\d`\n  m = {k = "v", l = "w",}\n}');
  const two = parse('// c\nstage.a { // d\n\n  m = {\n    k = "v",\n    l = "w",\n  }\n  x = "a\\\\d" /* e */\n}');
  assert.equal(firstDifference(one, two), undefined);
  const three = parse('stage.a {\n  x = `a\\d`\n  m = {k = "v", l = "z"}\n}');
  assert.match(firstDifference(one, three)!, /stage 1 \(stage.a\): m is .*"w".* here, .*"z"/);
  assert.match(firstDifference(one, [])!, /stage.a is not in the block/);
});

test('places like the sample and the values which differ', () => {
  const source = process(app('app_a'), app('app_b', { level: 'error' }), '  stage.decolorize {}',
    app('app_c', { lines: 128 }), '  stage.match {\n    selector = "{x=\\"1\\"}"\n    action   = "drop"\n  }');
  const { sample, places } = found(source, 0);
  assert.deepEqual(places.map((p) => p.line), [3, 18, 34]);
  const proposal = propose(sample, places);
  assert.deepEqual(proposal.params.map((p) => [p.name, p.switch, p.optional]),
    [['selector', false, false], ['max_lines', false, false], ['detected_level', false, false]]);
  assert.deepEqual(proposal.params[1].values, ['64', '64', '128']);
  assert.deepEqual(proposal.gaps, []);

  const definition = definitionText(sample, proposal, choices(), '  ');
  assert.equal(definition, `// title: App log
// param: selector Selector
// param: max_lines Max lines
// param: detected_level Detected level

stage.match {
  selector = "\${selector}"

  stage.decolorize {}
  // join
  stage.multiline {
    firstline = \`^\\d\`
    max_lines = "\${max_lines}"
  }

  stage.static_labels {
    values = {detected_level = "\${detected_level}"}
  }
}
`);
  assert.equal(useText('app_log', sample, places, 1, proposal, choices(), '  '), `stage.use "app_log" {
  selector       = \`{container_name="app_b"}\`
  max_lines      = 64
  detected_level = "error"
}`);
  assert.deepEqual(lostComments(sample, places[1], proposal, choices()), ['// join']);
});

test('a name, a label, a value which stays and an optional parameter', () => {
  const source = process(app('app_a'), app('app_b', { level: 'error' }));
  const { sample, places } = found(source, 0);
  const [selector, level] = propose(sample, places).params;
  const wanted = { [selector.id]: { name: 'containers', label: 'Containers' }, [level.id]: { take: false } };
  const proposal = propose(sample, places, wanted);
  assert.deepEqual(proposal.params.map((p) => p.taken), [true, false]);
  const definition = definitionText(sample, proposal, choices({ params: wanted }), '  ');
  assert.match(definition, /\/\/ param: containers Containers\n\n/);
  assert.match(definition, /detected_level = "warn"/);
  const optional = propose(sample, places, { [level.id]: { optional: true } });
  assert.match(definitionText(sample, optional, choices(), '  '), /\/\/ if: detected_level\n {2}stage.static_labels/);
});

test('a stage which some places lack is optional, with its own value or a switch', () => {
  const source = process(app('app_a'), app('app_b', { first: '^x' }), app('app_c', { multiline: false }));
  const { sample, places } = found(source, 0);
  const proposal = propose(sample, places);
  const first = proposal.params.find((p) => p.name === 'firstline')!;
  assert.deepEqual([first.optional, first.switch, first.values], [true, false, ['`^\\d`', '`^x`', undefined]]);
  assert.match(definitionText(sample, proposal, choices(), '  '), /\/\/ join\n {2}\/\/ if: firstline\n {2}stage.multiline/);

  const same = process(app('app_a'), app('app_c', { multiline: false }));
  const other = found(same, 0);
  const switched = propose(other.sample, other.places);
  assert.deepEqual(switched.params.map((p) => [p.name, p.switch, p.values]).at(-1), ['with_multiline', true, ['true', undefined]]);
  assert.match(definitionText(other.sample, switched, choices(), '  '), /\/\/ if: with_multiline\n {2}stage.multiline/);
  assert.match(useText('a', other.sample, other.places, 0, switched, choices(), '  '), /with_multiline = true/);
  assert.doesNotMatch(useText('a', other.sample, other.places, 1, switched, choices(), '  '), /with_multiline/);
});

test('own stages go to a slot, without one the place differs', () => {
  const extra = `    // only here
    stage.replace {
      expression = "(secret)"
      replace    = "*"
    }
`;
  const source = process(app('app_a'), app('app_b', { own: extra }));
  const { sample, places } = found(source, 0);
  const proposal = propose(sample, places);
  assert.deepEqual(proposal.gaps.map((g) => g.name), ['after_multiline']);
  const none = definitionText(sample, proposal, choices(), '  ');
  assert.doesNotMatch(none, /stage.slot/);
  assert.doesNotMatch(useText('a', sample, places, 1, proposal, choices(), '  '), /slot/);
  assert.deepEqual(lostComments(sample, places[1], proposal, choices()), ['// join', '// only here']);

  const slotted = choices({ slots: { [proposal.gaps[0].id]: 'more' } });
  assert.match(definitionText(sample, proposal, slotted, '  '), /max_lines = 64\n {2}\}\n\n {2}stage.slot "more" \{\}\n/);
  assert.equal(useText('a', sample, places, 1, proposal, slotted, '  '), `stage.use "a" {
  selector = \`{container_name="app_b"}\`
  slot "more" {
    // only here
    stage.replace {
      expression = "(secret)"
      replace    = "*"
    }
  }
}`);
  assert.deepEqual(lostComments(sample, places[1], proposal, slotted), ['// join']);
});

test('a block of several stages: runs of siblings, also inside a match', () => {
  const pair = (value: string, indent = '  ') => `${indent}stage.regex {\n${indent}  expression = "(?P<${value}>x)"\n${indent}}\n`
    + `${indent}stage.labels {\n${indent}  values = {level = ""}\n${indent}}`;
  const source = process(pair('a'), '  stage.decolorize {}',
    `  stage.match {\n    selector = "{a=\\"b\\"}"\n${pair('b', '    ')}\n  }`);
  const { sample, places } = found(source, 0, 1);
  assert.equal(places.length, 2);
  assert.equal(places[1].indent, '    ');
  const proposal = propose(sample, places);
  const uses = places.map((_, i) => useText('two', sample, places, i, proposal, choices(), '  '));
  const after = replaced(source, places, uses);
  assert.match(after, /\n {2}stage.use "two" \{\n {4}expression = "\(\?P<a>x\)"\n {2}\}\n {2}stage.decolorize/);
  assert.match(after, /\n {4}stage.use "two" \{\n {6}expression = "\(\?P<b>x\)"\n {4}\}\n {2}\}\n/);
});

test('the check compares the expansion of every place with its stages', () => {
  const source = process(app('app_a'), app('app_b'));
  const { sample, places } = found(source, 0);
  const body = JSON.parse(checkBody('a', 'D', '1.alloy', ['stage.use "a" {\n}', 'stage.use "a" {\n}'])) as
    { files: { name: string; content: string }[] };
  assert.deepEqual(body.files.map((f) => f.name), ['blocks/a.stages', '1.alloy']);
  const component = (i: number, text: string) => `loki.process "p${i}" {\n${text}\n}\n`;
  const answer = component(0, sample.text) + component(1, places[1].text.replace('64', '65'));
  assert.deepEqual(checkPlaces(answer, places), [undefined, 'stage 1.2 (stage.multiline): max_lines is 64 here, 65 in the block']);
});

test('the id and what the choices lack', () => {
  assert.equal(idOf('App log (2)'), 'app_log_2');
  assert.equal(idOf('12 ц'), '');
  const source = process(app('app_a'), app('app_b'));
  const { sample, places } = found(source, 0);
  const proposal = propose(sample, places);
  assert.equal(choiceProblem('app_log', [], proposal, choices()), undefined);
  assert.match(choiceProblem('app_log', ['app_log'], proposal, choices())!, /already/);
  assert.match(choiceProblem('app_log', [], proposal, choices({ params: { [proposal.params[0].id]: { name: 'a b' } } }))!, /a b/);
});
