import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saveBody } from './change.ts';
import { ByteText } from './splice.ts';
import { block, wiring } from './testing.ts';

const WRITE = block('loki.write "w"');
const PROCESS = block('loki.process "p"', 'forward_to = [loki.write.w.receiver]');

function removal(id: string, ...sources: string[]) {
  const out = wiring(...sources).remove(id);
  assert.ok('changes' in out, 'reason' in out ? out.reason : '');
  return { ...out, files: out.changes.map((c) => [c.name, c.content]) };
}
const refusal = (id: string, ...sources: string[]) => {
  const out = wiring(...sources).remove(id);
  return 'reason' in out ? out.reason : '';
};

test('a connected component goes with its file and the references to it', () => {
  const journal = block('loki.source.journal "j"', 'forward_to = [loki.process.p.receiver, loki.write.w.receiver]');
  const { files, notes, changes } = removal('loki.process.p', journal, PROCESS, WRITE);
  assert.deepEqual(files, [
    ['0.alloy', block('loki.source.journal "j"', 'forward_to = [loki.write.w.receiver]')],
    ['1.alloy', undefined],
  ]);
  assert.deepEqual(notes, [
    'loki.source.journal.j stops sending to loki.process.p.', 'loki.process.p stops sending to loki.write.w.', '1.alloy is removed.',
  ]);
  assert.deepEqual(JSON.parse(saveBody(changes)).files[1], { name: '1.alloy', base: '1.alloy', delete: true });
});

test('a required list stays empty, taken rules go with their line, required targets stay empty', () => {
  const rules = block('loki.relabel "r"', 'forward_to = []');
  const journal = block('loki.source.journal "j"', 'forward_to    = [loki.relabel.r.receiver]', 'relabel_rules = loki.relabel.r.rules');
  assert.deepEqual(removal('loki.relabel.r', journal, rules).files[0], ['0.alloy', block('loki.source.journal "j"', 'forward_to    = []')]);

  const found = block('discovery.docker "c"', 'host = "unix:///x"');
  const docker = block('loki.source.docker "d"', 'targets    = discovery.docker.c.targets', 'forward_to = []');
  assert.deepEqual(removal('discovery.docker.c', docker, found).files[0],
    ['0.alloy', block('loki.source.docker "d"', 'targets    = []', 'forward_to = []')]);
});

test('other blocks of the file stay, with the blank lines between them as they were', () => {
  const journal = block('loki.source.journal "j"', 'forward_to = [loki.process.p.receiver]');
  const gone = block('loki.source.journal "j"', 'forward_to = []');
  const note = `// a comment of the block\n${PROCESS}`;
  const at = (parts: string[]) => removal('loki.process.p', parts.join('\n'), WRITE).files;
  assert.deepEqual(at([journal, note]), [['0.alloy', gone]]);
  assert.deepEqual(at([note, journal]), [['0.alloy', gone]]);
  assert.deepEqual(at([journal, note, WRITE.replace('"w"', '"x"')]), [['0.alloy', `${gone}\n${WRITE.replace('"w"', '"x"')}`]]);
});

test('a file with more than the block stays', () => {
  const { files, notes } = removal('loki.process.p', `// header\n\n${PROCESS}`, WRITE);
  assert.deepEqual(files, [['0.alloy', '// header\n']]);
  assert.equal(notes.at(-1), '0.alloy stays: it holds more than this block.');
});

test('the byte order mark and CRLF survive', () => {
  const source = `\ufeff${PROCESS}\n// Ю\n${WRITE}`.replace(/\n/g, '\r\n');
  const end = new TextEncoder().encode(source.slice(0, source.indexOf('}') + 1)).length;
  assert.equal(new ByteText(source).withoutBlock({ commentStart: 0, end }), `\ufeff// Ю\r\n${WRITE.replace(/\n/g, '\r\n')}`);
});

test('a use that is not an item of a declared attribute blocks the removal and says where it is', () => {
  const expression = block('loki.source.journal "j"', 'labels     = {}', 'forward_to = concat([loki.process.p.receiver])');
  assert.match(refusal('loki.process.p', expression, PROCESS, WRITE), /loki\.source\.journal\.j uses .* in forward_to \(0\.alloy, line 3\)/);
  const unknown = block('some.thing "s"', 'output = [loki.process.p.receiver]');
  assert.match(refusal('loki.process.p', unknown, PROCESS, WRITE), /some\.thing\.s uses/);
});
