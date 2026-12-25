import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ArgData, ComponentData, NodeData } from './api.ts';
import type { Block, Values } from './block.ts';
import { PrometheusRelabelComponent, RelabelComponent, createComponent } from './component.ts';
import { ListField, StringField } from './fields.ts';
import { Rule } from './rule.ts';
import { writeBlock } from './write.ts';

/** The block at `header` as the backend would send it: one attribute per line or one-line block, byte offsets. */
function node(source: string, header: string): NodeData {
  const bytes = (to: number) => Buffer.byteLength(source.slice(0, to));
  const start = source.indexOf(header);
  let depth = 0;
  let end = source.indexOf('{', start);
  for (; ; end++) {
    if (source[end] === '"' || source[end] === '`') end = source.indexOf(source[end], end + 1);
    else if (source[end] === '{') depth++;
    else if (source[end] === '}' && !--depth) break;
  }
  end++;
  let commentStart = source.lastIndexOf('\n', start) + 1;
  const comment: string[] = [];
  while (commentStart > 0) {
    const above = source.lastIndexOf('\n', commentStart - 2) + 1;
    const line = source.slice(above, commentStart).trim();
    if (!line.startsWith('//')) break;
    comment.unshift(line.slice(2).trim());
    commentStart = above;
  }
  const args: ArgData[] = [];
  const open = source.indexOf('{', start) + 1;
  // Like the backend: a component does not list its rules.
  const body = source.slice(open, end - 1).replace(/^\s*rule \{[^{}]*\}/gm, (m) => m.replace(/[^\n]/g, ' '));
  for (const m of body.matchAll(/(\w+)([ \t]*=[ \t]*)("(?:\\.|[^"\\\n])*"|`[^`]*`|\[[^\]]*\]|[^\s}]+(?:\([^)]*\))?)/g)) {
    const nameStart = open + m.index;
    const from = nameStart + m[1].length + m[2].length;
    args.push({ name: m[1], raw: m[3], start: bytes(from), end: bytes(from + m[3].length), nameStart: bytes(nameStart) });
  }
  return {
    comment: comment.join('\n'), commentStart: bytes(commentStart), line: 1, start: bytes(start), end: bytes(end),
    raw: source.slice(start, end), args,
  };
}

/** The new file after the given fields of a block got these texts (undefined: cleared). */
function change(source: string, block: Block, texts: Record<string, string | undefined>, comment = block.data.comment): string {
  const values: Values = block.values();
  for (const [name, text] of Object.entries(texts)) {
    const expression = values[name]?.expression ?? false;
    values[name] = text === undefined ? undefined : { text, expression };
  }
  return writeBlock(source, block, { comment, values });
}

const FILE = [
  '// Метки.',
  'loki.relabel "s" {',
  '\tforward_to = [loki.write.default.receiver]',
  '',
  '\t// Хост из адреса.',
  '\trule {',
  '\t\tsource_labels = ["__syslog_connection_ip_address"]',
  '\t\tregex         = `(\\d+)\\..*` // сеть',
  '\t\ttarget_label  = "host"',
  '\t}',
  '',
  '\trule {',
  '\t\taction = "labeldrop"',
  '\t\tregex  = sys.env("DROP")',
  '\t}',
  '}',
  '',
].join('\n');

const rule = (source: string, header = 'rule {') => new Rule(node(source, header));

test('rule: unchanged values give the same bytes', () => {
  for (const eol of ['\n', '\r\n']) {
    for (const bom of ['', '\ufeff']) {
      const source = bom + FILE.replaceAll('\n', eol);
      assert.equal(change(source, rule(source), {}), source);
    }
  }
});

test('rule: only the changed attributes are replaced, added and removed', () => {
  for (const eol of ['\n', '\r\n']) {
    const source = FILE.replaceAll('\n', eol);
    assert.equal(change(source, rule(source), { target_label: 'хост' }), source.replace('"host"', '"хост"'));
    assert.equal(change(source, rule(source), { regex: '(\\d+)' }), source.replace('`(\\d+)\\..*`', '`(\\d+)`'));
    assert.equal(
      change(source, rule(source), { replacement: 'h-$1' }),
      source.replace(`"host"${eol}`, `"host"${eol}\t\treplacement   = "h-$1"${eol}`),
    );
    assert.equal(
      change(source, rule(source), { source_labels: undefined }),
      source.replace(`\t\tsource_labels = ["__syslog_connection_ip_address"]${eol}`, ''),
    );
    // A comment behind the removed value stays.
    assert.equal(change(source, rule(source), { regex: undefined }), source.replace('regex         = `(\\d+)\\..*` ', ''));
    assert.equal(
      change(source, rule(source), {}, 'Новый\nкомментарий'),
      source.replace(`\t// Хост из адреса.${eol}`, `\t// Новый${eol}\t// комментарий${eol}`),
    );
  }
});

test('rule: a default that was not in the file is not written', () => {
  assert.equal(change(FILE, rule(FILE), { action: 'replace', separator: ';', replacement: '$1' }), FILE);
  const source = 'rule {\n\tseparator = "+"\n\ttarget_label = "x"\n}\n';
  assert.equal(change(source, rule(source), { separator: ';' }), source.replace('"+"', '";"'));
});

test('rule: an expression stays an expression', () => {
  const second = () => rule(FILE, 'rule {\n\t\taction');
  assert.deepEqual(second().values().regex, { text: 'sys.env("DROP")', expression: true });
  assert.equal(change(FILE, second(), { regex: 'sys.env("OTHER")' }), FILE.replace('"DROP"', '"OTHER"'));
  assert.equal(change(FILE, second(), {}, 'Шум.'), FILE.replace('\trule {\n\t\taction', '\t// Шум.\n\trule {\n\t\taction'));
});

test('rule: one-line and empty blocks', () => {
  for (const [from, to] of [
    ['p {\n  rule {}\n}\n', 'p {\n  rule {\n    target_label = "x"\n  }\n}\n'],
    ['p {\n\trule { action = "replace" }\n}\n', 'p {\n\trule { action = "replace" \n\t\ttarget_label = "x"\n\t}\n}\n'],
  ]) {
    assert.equal(change(from, rule(from), { target_label: 'x' }), to);
  }
});

/** What each action allows and needs, from Validate() of Alloy v1.23.0. */
const ALL = ['source_labels', 'separator', 'regex', 'target_label', 'replacement', 'modulus'];
const ACTIONS: [string, string[], string[]][] = [
  ['replace', ALL, ['target_label']],
  ['keep', ALL, []],
  ['drop', ALL, []],
  ['labelmap', ALL, []],
  ['hashmod', ALL, ['target_label', 'modulus']],
  ['lowercase', ALL.filter((f) => f !== 'replacement'), ['target_label']],
  ['uppercase', ALL.filter((f) => f !== 'replacement'), ['target_label']],
  ['keepequal', ['source_labels', 'target_label'], ['target_label']],
  ['dropequal', ['source_labels', 'target_label'], ['target_label']],
  ['labeldrop', ['regex'], []],
  ['labelkeep', ['regex'], []],
];

test('rule: every action says what it allows and needs, and writes nothing else', () => {
  const source = 'rule {\n\tsource_labels = ["a"]\n\tseparator = "+"\n\tregex = "r"\n\ttarget_label = "t"\n\treplacement = "p"\n\tmodulus = 3\n}\n';
  const block = rule(source);
  const options = block.fields[0];
  assert.deepEqual(ACTIONS.map(([a]) => a).sort(), [...(options as unknown as { options: string[] }).options].sort());
  for (const [action, allowed, needed] of ACTIONS) {
    const values: Values = { ...block.values(), action: { text: action, expression: false } };
    assert.deepEqual(Object.keys(block.disabled(values)).sort(), ALL.filter((f) => !allowed.includes(f)).sort(), action);
    assert.deepEqual(Object.keys(block.validate(values)), [], action);
    assert.deepEqual(Object.keys(block.validate({ action: values.action })).sort(), [...needed].sort(), action);
    const written = writeBlock(source, block, { comment: '', values });
    const names = [...written.matchAll(/^\t(\w+) =/gm)].map((m) => m[1]);
    assert.deepEqual(names.sort(), ['action', ...allowed].filter((f) => action !== 'replace' || f !== 'action').sort(), action);
  }
});

test('rule: summary', () => {
  assert.equal(rule(FILE).title, 'replace');
  assert.equal(rule(FILE).summary(), '__syslog_connection_ip_address  ~ (\\d+)\\..*  → host');
  assert.equal(rule(FILE, 'rule {\n\t\taction').summary(), '~ sys.env("DROP")');
});

test('fields: literals and expressions', () => {
  const list = new ListField('l');
  assert.deepEqual(list.read('[\n  "a",\n  `b`,\n]'), { text: 'a, b', expression: false });
  assert.equal(list.write({ text: 'a,  c ,', expression: false }), '["a", "c"]');
  for (const raw of ['["a", sys.env("B")]', 'x.targets', '["a,b"]']) assert.equal(list.read(raw).expression, true, raw);
  const string = new StringField('s');
  assert.equal(string.read('"a" + "b"').expression, true);
  assert.equal(string.write({ text: 'a`\\', expression: false }, '`x`'), '"a`\\\\"');
});

const component = (source: string, name: string) =>
  createComponent({
    ...node(source, `${name} "s"`), id: `${name}.s`, name, label: 's', stages: [], refs: [], rules: [],
  } satisfies ComponentData);

test('component: settings, classes and the caches of prometheus.relabel', () => {
  const block = component(FILE, 'loki.relabel');
  assert.ok(block instanceof RelabelComponent);
  assert.equal(block.page, 'rules');
  assert.equal(
    change(FILE, block, { max_cache_size: '500' }),
    FILE.replace('receiver]\n', 'receiver]\n\tmax_cache_size = 500\n'),
  );
  assert.equal(change(FILE, block, { max_cache_size: '10000' }), FILE);
  assert.ok(block.validate({}).forward_to);

  const metrics = component('prometheus.relabel "s" {\n\tforward_to = []\n}\n', 'prometheus.relabel');
  assert.ok(metrics instanceof PrometheusRelabelComponent);
  const check = (size?: string, ttl?: string) => !!metrics.validate({
    ...metrics.values(),
    max_cache_size: size === undefined ? undefined : { text: size, expression: false },
    cache_ttl: ttl === undefined ? undefined : { text: ttl, expression: false },
  }).cache_ttl;
  assert.deepEqual([check(), check('0', '10m'), check('5', '10m'), check('0')], [false, false, true, true]);
});
