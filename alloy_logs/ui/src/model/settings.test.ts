import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentData } from './api.ts';
import { createComponent } from './component.ts';
import type { ComponentBlock } from './component.ts';
import { NewComponent } from './create.ts';
import { MapField } from './fields.ts';
import type { Value } from './fields.ts';
import { complete, formOf, newChild } from './settings.ts';
import type { Form } from './settings.ts';
import { node } from './testing.ts';
import { sameForm, writeBlock } from './write.ts';

const literal = (text: string): Value => ({ text, expression: false });

function open(source: string, name: string): { block: ComponentBlock; form: Form } {
  const data = { ...node(source, `${name} "x"`), id: `${name}.x`, name, label: 'x', stages: [], refs: [], rules: [] } as ComponentData;
  const block = createComponent(data);
  return { block, form: formOf(block) };
}

const save = (source: string, block: ComponentBlock, { values, children }: Form) =>
  writeBlock(source, block, { comment: block.data.comment, values, children });

/** A new component with these values in it and in the first block of each slot. */
function created(name: string, inner: Record<string, string> = {}, values: Record<string, string> = {}) {
  const component = new NewComponent(name, []);
  const form = component.block.initial!;
  const set = (target: Form, texts: Record<string, string>) =>
    Object.entries(texts).forEach(([field, text]) => (target.values[field] = literal(text)));
  set(form, values);
  Object.values(form.children).forEach((list) => list.forEach((child) => set(child, inner)));
  return { form, block: component.block, content: component.changes('x', { comment: '', ...form })[0].content };
}

test('a new component has its required blocks', () => {
  const url = 'http://loki:3100/loki/api/v1/push';
  const { block, form, content } = created('loki.write', { url }, { external_labels: 'host=ha, env = prod' });
  assert.equal(content, `loki.write "x" {
\texternal_labels = {host = "ha", env = "prod"}

\tendpoint {
\t\turl = "${url}"
\t}
}
`);
  assert.ok(complete(block, form));
  assert.ok(!complete(block, { ...form, children: { endpoint: [] } }));
  assert.ok(!complete(block, { ...form, children: { endpoint: [newChild('endpoint', block.slots.endpoint)] } }));
});

test('a new source', () => {
  assert.equal(created('loki.source.syslog', { address: '0.0.0.0:1514', protocol: 'udp' }).content, `loki.source.syslog "x" {
\tforward_to = []

\tlistener {
\t\taddress  = "0.0.0.0:1514"
\t\tprotocol = "udp"
\t}
}
`);
  assert.equal(created('loki.source.journal').content, 'loki.source.journal "x" {\n\tforward_to = []\n}\n');
  assert.equal(created('loki.process').content, 'loki.process "x" {\n\tforward_to = []\n}\n');
});

const WRITE = [
  'loki.write "x" {',
  '  // Основной.',
  '  endpoint {',
  '    url = "http://a" // адрес',
  '',
  '    basic_auth {',
  '      username = "u"',
  '      password = sys.env("P")',
  '    }',
  '  }',
  '',
  '  endpoint {',
  '    url = "http://b"',
  '  }',
  '}',
  '',
].join('\r\n');

test('an unchanged form changes nothing', () => {
  const { block, form } = open(WRITE, 'loki.write');
  assert.equal(form.children.endpoint.length, 2);
  assert.equal(form.children.endpoint[0].children.basic_auth[0].values.username?.text, 'u');
  assert.ok(sameForm(form, formOf(block)));
  assert.equal(save(WRITE, block, form), WRITE);
});

test('a nested value changes, the rest stays byte for byte', () => {
  const { block, form } = open(WRITE, 'loki.write');
  form.children.endpoint[0].children.basic_auth[0].values.username = literal('v');
  form.children.endpoint[1].values.tenant_id = literal('t');
  assert.equal(save(WRITE, block, form), WRITE
    .replace('username = "u"', 'username = "v"')
    .replace('url = "http://b"\r\n', 'url = "http://b"\r\n    tenant_id = "t"\r\n'));
});

test('a block is added behind the others and removed with its blank line', () => {
  const { block, form } = open(WRITE, 'loki.write');
  const [first, second] = form.children.endpoint;
  const extra = newChild('endpoint', block.slots.endpoint);
  extra.values.url = literal('http://c');
  assert.equal(save(WRITE, block, { ...form, children: { endpoint: [first, second, extra] } }),
    WRITE.replace(/}\r\n}\r\n$/, '}\r\n\r\n  endpoint {\r\n    url = "http://c"\r\n  }\r\n}\r\n'));
  assert.equal(save(WRITE, block, { ...form, children: { endpoint: [first] } }),
    WRITE.replace('\r\n\r\n  endpoint {\r\n    url = "http://b"\r\n  }', ''));
});

test('a block and an attribute into a block on one line', () => {
  const source = 'loki.source.api "x" {}\n';
  const { block, form } = open(source, 'loki.source.api');
  const http = newChild('http', block.slots.http);
  http.values.listen_port = literal('3500');
  form.values.forward_to = { text: '[]', expression: true };
  assert.equal(save(source, block, { ...form, children: { http: [http] } }),
    'loki.source.api "x" {\n\tforward_to = []\n\n\thttp {\n\t\tlisten_port = 3500\n\t}\n}\n');
});

test('a port that is not published is warned about', () => {
  const listener = created('loki.source.syslog').form.children.listener[0];
  const warned = (address: string, protocol?: string) =>
    !!listener.block.warnings({ address: literal(address), protocol: protocol ? literal(protocol) : undefined }).address;
  assert.ok(warned('0.0.0.0:1514'));
  assert.ok(warned('0.0.0.0:3500', 'udp'));
  assert.ok(!warned('0.0.0.0:3500'));
  const api = created('loki.source.api').block;
  assert.ok(api.missing.http);
  const http = newChild('http', api.slots.http).block;
  assert.ok(http.warnings({}).listen_port);
  assert.ok(!http.warnings({ listen_port: literal('3500') }).listen_port);
});

test('a map is read only when it can be shown', () => {
  const field = new MapField('labels', { hint: 'labels' });
  assert.deepEqual(field.read('{ job = "a", "my-key" = "b=c", }'), literal('job=a, my-key=b=c'));
  assert.equal(field.write(literal('job=a, my-key=b=c')), '{job = "a", "my-key" = "b=c"}');
  assert.deepEqual(field.read('{}'), literal(''));
  for (const raw of ['{job = sys.env("X")}', '{job = "a,b"}', '{\n // note\n job = "a",\n}', 'local.x.y']) {
    assert.ok(field.read(raw).expression, raw);
  }
  assert.ok(field.check(literal('job')));
});

test('no field takes a secret', () => {
  const names = (block: { fields: readonly { name: string }[]; slots: object }): string[] => [
    ...block.fields.map((f) => f.name),
    ...Object.values(block.slots as Record<string, Parameters<typeof newChild>[1]>).flatMap((t) => names(newChild('x', t).block)),
  ];
  const all = ['loki.write', 'loki.source.api', 'loki.source.syslog'].flatMap((n) => names(new NewComponent(n, []).block));
  assert.deepEqual(all.filter((n) => /password$|token$|secret|credentials$/.test(n)), []);
});
