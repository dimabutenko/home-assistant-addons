import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ArgData, StageData } from './api.ts';
import { matchResult, resultText, sections } from './sections.ts';
import { createStage } from './stage.ts';
import { block, node } from './testing.ts';

const isStage = (a: ArgData) => a.name.startsWith('stage.') && a.nameStart === a.start;
const stageData = (a: ArgData): StageData => ({
  type: a.name.slice('stage.'.length), comment: '', commentStart: a.start, line: 0, start: a.start, end: a.end, raw: a.raw,
  args: (a.args ?? []).filter((inner) => !isStage(inner)), stages: (a.args ?? []).filter(isStage).map(stageData),
});
/** The stages of a loki.process with this body. */
const chain = (...stages: string[]) => node(block('loki.process "journal"', ...stages), 'loki.process').args
  .filter(isStage).map((a) => createStage(stageData(a)));

const stage = (type: string, ...lines: string[]) => block(`stage.${type}`, ...lines);
const match = (selector: string, ...lines: string[]) => stage('match', `selector = \`${selector}\``, ...lines);
const constant = (name: string, value: string) => stage('static_labels', `values = {${name} = "${value}"}`);
const outline = (stages: ReturnType<typeof chain>) =>
  sections(stages).map((s) => `${s.title}${s.names && ` ${s.names}`}: ${s.stages.length}`);
/** The results of the top-level match stages. */
const results = (stages: ReturnType<typeof chain>) => stages.flatMap((s, i) => (
  s.data.type === 'match' ? [resultText(matchResult(s, stages.slice(0, i)))] : []));

// The structure of the chosen mockup, with made-up values.
const journal = chain(
  stage('replace', 'expression = "password=(\\\\S+)"'),
  stage('replace', 'expression = "token=(\\\\S+)"'),
  match('{container_name="app_router"}',
    stage('replace', 'expression = "^(\\\\s)"'),
    stage('multiline', 'firstline = "^x"'),
    stage('regex', 'expression = `^\\[\\d+\\] (?P<detected_level>[CWNID])`'),
    stage('template', 'source = "detected_level"', 'template = `{{ if eq .Value "C" }}critical{{ else }}{{ .Value }}{{ end }}`'),
    stage('structured_metadata', 'values = {detected_level = ""}')),
  constant('site', 'home'),
  match('{container_name=""}', stage('static_labels', 'values = {source = "journal", device = "host"}')),
  match('{container_name!=""}', constant('source', 'container')),
  match('{container_name=~"app_.+"}',
    stage('regex', 'expression = `^app_(?P<slug>.+)$`', 'source = "container_name"'),
    stage('template', 'source = "device"', 'template = `{{ .slug | Replace "_" "-" -1 }}`'),
    stage('labels', 'values = {device = ""}')),
  match('{syslog_identifier!=""}',
    stage('template', 'source = "service_name"', 'template = `{{ index . "syslog_identifier" }}`'),
    stage('labels', 'values = {service_name = ""}')),
  match('{syslog_identifier=""}', constant('service_name', 'journal')),
  stage('label_drop', 'values = ["container_name", "syslog_identifier", "job"]'),
);

test('the sections of the mockup', () => {
  assert.deepEqual(outline(journal), [
    'Changes the line: 2',
    'Writes detected_level (structured metadata): 1',
    'Writes site: 1',
    'Writes source, device: 3',
    'Writes service_name: 2',
    'Removes container_name, syslog_identifier, job: 1',
  ]);
});

test('the results of the matches of the mockup', () => {
  assert.deepEqual(results(journal), [
    'detected_level ← line · changes the line',
    'source = journal, device = host',
    'source = container',
    'device ← container_name',
    'service_name ← syslog_identifier',
    'service_name = journal',
  ]);
  assert.equal(matchResult(journal[2], []).count, 5);
});

test('runs that write other names stay apart, and a run collects its names', () => {
  assert.deepEqual(outline(chain(
    stage('static_labels', 'values = {a = "1", b = "2"}'),
    stage('static_labels', 'values = {b = "3", c = "4"}'),
    constant('c', '5'),
    constant('d', '6'),
    stage('structured_metadata', 'values = {d = ""}'),
  )), ['Writes a, b, c: 3', 'Writes d: 1', 'Writes d (structured metadata): 1']);
});

test('stages that write nothing are told by what they do to the line', () => {
  const one = (...stages: string[]) => outline(chain(...stages));
  assert.deepEqual(one(stage('drop', 'expression = "x"'), stage('sampling', 'rate = 0.5')), ['Drops lines: 2']);
  assert.deepEqual(one(stage('drop', 'expression = "x"'), stage('decolorize')), ['Changes the line: 2']);
  assert.deepEqual(one(stage('limit', 'rate = 1', 'burst = 2')), ['Other: 1']);
  assert.deepEqual(one(stage('limit', 'rate = 1', 'burst = 2', 'drop = true')), ['Drops lines: 1']);
  assert.deepEqual(one(stage('replace', 'expression = "x"', 'source = "a"'), stage('drop', 'expression = "x"')), ['Other: 2']);
  assert.deepEqual(one(match('{a="b"}', 'action = "drop"'), match('{a="c"}', stage('drop', 'expression = "x"'))), ['Drops lines: 2']);
  // Parsed on its own: the helper leaves the rule blocks out of a component.
  const truncate = (...rule: string[]) => createStage({
    ...node(stage('truncate', 'rule {', 'limit = "1KiB"', ...rule, '}'), 'stage.truncate'), type: 'truncate', stages: [],
  });
  assert.deepEqual(outline([truncate()]), ['Changes the line: 1']);
  assert.deepEqual(outline([truncate('source_type = "label"')]), ['Other: 1']);
  assert.deepEqual(one(stage('label_keep', 'values = ["a", "b"]'), stage('structured_metadata_drop', 'values = ["c"]')),
    ['Removes all except a, b, c (structured metadata): 2']);
});

test('a match counts the writes of every depth, and one that drops has none', () => {
  const stages = chain(
    match('{a="b"}', match('{c="d"}', constant('level', 'error')), match('{c="e"}', constant('level', 'warn'), stage('decolorize'))),
    match('{a="b"}', 'action = "drop"'),
  );
  assert.deepEqual(results(stages), ['level = error, level = warn · changes the line', 'drops lines']);
});

test('a computed value is traced to what was read', () => {
  const written = (...stages: string[]) => results(chain(match('{a="b"}', ...stages)))[0];
  const labels = (name: string) => stage('labels', `values = {out = "${name}"}`);
  assert.equal(written(stage('json', 'expressions = {msg = "message"}'), stage('regex', 'expression = "(?P<id>x)"', 'source = "msg"'),
    labels('id')), 'out ← line');
  assert.equal(written(stage('logfmt', 'mapping = {lvl = ""}', 'source = "raw"'), labels('lvl')), 'out ← raw');
  assert.equal(written(stage('pattern', 'pattern = "<_> <user> <_>"'), labels('user')), 'out ← line');
  assert.equal(written(labels('unit')), 'out ← unit');
  assert.equal(written(stage('template', 'source = "t"', 'template = "{{ .a }}-{{ .b }}"'), labels('t')), 'out ← a, b');
  assert.equal(written(stage('template', 'source = "t"', 'template = "{{ .Entry }}"'), labels('t')), 'out ← line');
  assert.equal(written(stage('template', 'source = "t"', 'template = "fixed"'), labels('t')), 'out ← ?');
  assert.equal(written(stage('regex', 'expression = "(?P<id>x)"', 'source = env("S")'), labels('id')), 'out ← ?');
  // A name that an earlier stage of the outer chain made.
  assert.deepEqual(results(chain(stage('json', 'expressions = {id = ""}'), match('{a="b"}', labels('id')))), ['out ← line']);
});

test('what is not a literal is shown as written', () => {
  const results1 = (...stages: string[]) => results(chain(match('{a="b"}', ...stages)))[0];
  assert.equal(results1(stage('static_labels', 'values = {host = sys.env("HOST")}')), 'host = sys.env("HOST")');
  assert.equal(results1(stage('static_labels', 'values = local.file.labels.content')), 'local.file.labels.content');
  assert.equal(results1(stage('regex', 'expression = env("E")', 'labels_from_groups = true')), '');
});

test('parsing stages can write labels themselves', () => {
  assert.deepEqual(outline(chain(
    stage('cri'),
    stage('docker'),
    stage('regex', 'expression = "(?P<level>x)"', 'labels_from_groups = true'),
  )), ['Writes stream: 2', 'Writes level: 1']);
});
