import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sections, text } from './detail.ts';
import type { Answer } from './detail.ts';

// Answers of GET api/v0/web/components/<id> recorded from Alloy 1.23.0, paths shortened: a local.file whose file was
// removed, a loki.write with a password from it, a loki.source.file that reads two files.
const TOKEN: Answer = JSON.parse(String.raw`{"health":{"state":"unhealthy","message":"failed to read file: open /data/secret.txt: The system cannot find the file specified.","updatedTime":"2026-12-28T06:02:13.8247001+01:00"},"arguments":[{"name":"filename","type":"attr","value":{"type":"string","value":"/data/secret.txt"}},{"name":"is_secret","type":"attr","value":{"type":"bool","value":true}}],"exports":[{"name":"content","type":"attr","value":{"type":"capsule","value":"(secret)"}}],"debugInfo":[]}`);
const WRITE: Answer = JSON.parse(String.raw`{"health":{"state":"healthy","message":"started component","updatedTime":"2026-12-28T06:02:05.9249792+01:00"},"arguments":[{"name":"endpoint","type":"block","body":[{"name":"url","type":"attr","value":{"type":"string","value":"http://127.0.0.1:1/loki/api/v1/push"}},{"name":"headers","type":"attr","value":{"type":"object","value":[{"key":"X","value":{"type":"string","value":"1"}}]}},{"name":"basic_auth","type":"block","body":[{"name":"username","type":"attr","value":{"type":"string","value":"u"}},{"name":"password","type":"attr","value":{"type":"capsule","value":"(secret)"}}]}]},{"name":"external_labels","type":"attr","value":{"type":"object","value":[{"key":"host","value":{"type":"string","value":"h"}}]}}],"exports":[{"name":"receiver","type":"attr","value":{"type":"capsule","value":"loki.write.w.receiver"}}],"debugInfo":[]}`);
const SOURCE: Answer = JSON.parse(String.raw`{"health":{"state":"healthy","message":"started component","updatedTime":"2026-12-28T06:02:05.9249792+01:00"},"arguments":[{"name":"targets","type":"attr","value":{"type":"array","value":[{"type":"object","value":[{"key":"__path__","value":{"type":"string","value":"/data/alloy.log"}},{"key":"job","value":{"type":"string","value":"x"}}]},{"type":"object","value":[{"key":"__path__","value":{"type":"string","value":"/data/data.log"}},{"key":"job","value":{"type":"string","value":"x"}}]}]}},{"name":"forward_to","type":"attr","value":{"type":"array","value":[{"type":"capsule","value":"loki.process.p.receiver"}]}}],"exports":[],"debugInfo":[{"name":"targets_info","type":"block","body":[{"name":"path","type":"attr","value":{"type":"string","value":"/data/alloy.log"}},{"name":"labels","type":"attr","value":{"type":"string","value":"{job=\"x\"}"}},{"name":"is_running","type":"attr","value":{"type":"bool","value":true}},{"name":"read_offset","type":"attr","value":{"type":"number","value":4666}}]},{"name":"targets_info","type":"block","body":[{"name":"path","type":"attr","value":{"type":"string","value":"/data/data.log"}},{"name":"labels","type":"attr","value":{"type":"string","value":"{job=\"x\"}"}},{"name":"is_running","type":"attr","value":{"type":"bool","value":true}},{"name":"read_offset","type":"attr","value":{"type":"number","value":9}}]}]}`);

test('an unhealthy component: why, and the secret export masked', () => {
  assert.equal(TOKEN.health.state, 'unhealthy');
  assert.match(TOKEN.health.message!, /^failed to read file: /);
  assert.deepEqual(sections(TOKEN), [
    { title: 'Arguments in effect', tables: [{ block: '', rows: [{ name: 'filename', value: '"/data/secret.txt"' }, { name: 'is_secret', value: 'true' }] }] },
    { title: 'Exports', tables: [{ block: '', rows: [{ name: 'content', value: '(secret)' }] }] },
  ]);
});

test('blocks are tables by their path', () => {
  const tables = sections(WRITE)[0].tables;
  assert.deepEqual(tables.map((t) => t.block), ['', 'endpoint', 'endpoint / basic_auth']);
  assert.deepEqual(tables[0].rows, [{ name: 'external_labels', value: '{\n  host = "h",\n}' }]);
  assert.deepEqual(tables[2].rows[1], { name: 'password', value: '(secret)' });
});

test('blocks of the same name are numbered, lists of objects have an item per line', () => {
  const [args, debug] = sections(SOURCE);
  assert.equal(args.tables[0].rows[1].value, '[loki.process.p.receiver]');
  assert.match(args.tables[0].rows[0].value, /^\[\n  \{\n    __path__ = "\/data\/alloy.log",\n    job = "x",\n  \},\n/);
  assert.deepEqual(debug.tables.map((t) => t.block), ['targets_info #1', 'targets_info #2']);
  assert.deepEqual(debug.tables[1].rows.at(-1), { name: 'read_offset', value: '9' });
});

test('a key that is not an identifier is quoted, a block without attributes stays', () => {
  assert.equal(text({ type: 'object', value: [{ key: 'a-b', value: { type: 'null' } }] }), '{\n  "a-b" = null,\n}');
  const empty = sections({ health: { state: 'healthy' }, arguments: [{ type: 'block', name: 'wal', body: [] }] });
  assert.deepEqual(empty[0].tables, [{ block: 'wal', rows: [] }]);
});
