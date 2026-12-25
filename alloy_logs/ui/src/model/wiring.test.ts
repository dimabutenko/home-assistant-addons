import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentData, FileData } from './api.ts';
import { createComponent } from './component.ts';
import { componentEdges, components } from './graph.ts';
import { node } from './testing.ts';
import { Wiring } from './wiring.ts';

/** A file with its components and, like the backend, the references between the blocks of all `ids`. */
function file(name: string, source: string): FileData {
  const list = [...source.matchAll(/^([a-z_.]+) "(\w+)"/gm)].map(([header, type, label]) => {
    const data = node(source, header);
    const refs = data.args.flatMap((a) => [...a.raw.matchAll(/([a-z_]+\.[a-z_.]+\.\w+)\.(\w+)/g)]
      .map(([, target, port]) => ({ target, export: port, attr: a.name })));
    return { ...data, id: `${type}.${label}`, name: type, label, stages: [], refs, rules: [] } as ComponentData;
  });
  return { name, source, hash: name, components: list };
}

const block = (header: string, ...lines: string[]) => `${header} {\n${lines.map((l) => `  ${l}\n`).join('')}}\n`;

const JOURNAL = block('loki.source.journal "j"', 'forward_to = []');
const DOCKER = block('loki.source.docker "d"', 'host       = "unix:///x"', 'targets    = []', 'forward_to = []');
const PROCESS = block('loki.process "p"', 'forward_to = [loki.write.w.receiver]');
const WRITE = block('loki.write "w"');
const RULES = block('loki.relabel "r"', 'forward_to = []');
const FOUND = block('discovery.docker "c"', 'host = "unix:///x"');
const METRICS = block('prometheus.remote_write "m"');

const wiring = (...sources: string[]) => new Wiring(sources.map((source, i) => file(`${i}.alloy`, source)));
const all = () => wiring(JOURNAL, DOCKER, PROCESS, WRITE, RULES, FOUND, METRICS);

function content(outcome: ReturnType<Wiring['connect']>): string {
  assert.ok('changes' in outcome, 'reason' in outcome ? outcome.reason : '');
  assert.equal(outcome.changes.length, 1);
  return outcome.changes[0].content;
}
const reason = (outcome: ReturnType<Wiring['connect']>) => ('reason' in outcome ? outcome.reason : '');

test('only matching signals connect', () => {
  const w = all();
  const yes = [
    ['loki.source.journal.j', 'loki.process.p'], ['loki.process.p', 'loki.write.w'], ['loki.relabel.r', 'loki.write.w'],
    ['loki.relabel.r', 'loki.source.journal.j'], ['discovery.docker.c', 'loki.source.docker.d'],
  ];
  const no = [
    ['loki.process.p', 'loki.source.journal.j'], ['loki.write.w', 'loki.process.p'], ['loki.source.journal.j', 'loki.source.docker.d'],
    ['loki.source.journal.j', 'prometheus.remote_write.m'], ['discovery.docker.c', 'loki.source.journal.j'],
    ['loki.process.p', 'loki.process.p'],
  ];
  for (const [from, to] of yes) assert.ok(w.matches(from, to), `${from} → ${to}`);
  for (const [from, to] of no) assert.ok(!w.matches(from, to), `${from} → ${to}`);
});

test('sending goes into forward_to of the sender', () => {
  assert.equal(content(all().connect('loki.source.journal.j', 'loki.process.p')),
    JOURNAL.replace('[]', '[loki.process.p.receiver]'));
});

test('taking goes into the attribute of the taker, rules replace the old ones', () => {
  const w = all();
  assert.equal(content(w.connect('loki.relabel.r', 'loki.source.journal.j')),
    JOURNAL.replace('[]\n', '[]\n  relabel_rules = loki.relabel.r.rules\n'));
  assert.equal(content(w.connect('discovery.docker.c', 'loki.source.docker.d')),
    DOCKER.replace('targets    = []', 'targets    = discovery.docker.c.targets'));
  const used = JOURNAL.replace('[]\n', '[]\n  relabel_rules = loki.relabel.old.rules\n');
  assert.equal(content(wiring(used, RULES).connect('loki.relabel.r', 'loki.source.journal.j')), used.replace('.old.', '.r.'));
});

test('a list with one item per line stays so, with CRLF', () => {
  const source = 'loki.process "p" {\r\n\tforward_to = [\r\n\t\tloki.write.w.receiver,\r\n\t]\r\n}\r\n';
  assert.equal(content(wiring(source, WRITE, RULES).connect('loki.process.p', 'loki.relabel.r')),
    source.replace('receiver,\r\n', 'receiver,\r\n\t\tloki.relabel.r.receiver,\r\n'));
});

test('no second line, no loop, no expression', () => {
  assert.match(reason(all().connect('loki.process.p', 'loki.write.w')), /already/);
  const back = block('loki.relabel "back"', 'forward_to = [loki.process.p.receiver]');
  assert.match(reason(wiring(PROCESS, WRITE, back).connect('loki.process.p', 'loki.relabel.back')), /loop/);
  const code = block('loki.process "x"', 'forward_to = concat([loki.write.w.receiver])');
  assert.match(reason(wiring(code, WRITE, RULES).connect('loki.process.x', 'loki.relabel.r')), /not a list/);
});

test('a source may send to the block whose rules it uses', () => {
  const used = block('loki.source.journal "j"', 'forward_to    = []', 'relabel_rules = loki.relabel.r.rules');
  assert.match(content(wiring(used, RULES).connect('loki.source.journal.j', 'loki.relabel.r')), /\[loki\.relabel\.r\.receiver\]/);
});

test('disconnect takes the reference out', () => {
  const sources = [
    block('loki.source.journal "j"', 'forward_to    = [loki.process.p.receiver, loki.write.w.receiver]',
      'relabel_rules = loki.relabel.r.rules'),
    block('loki.source.docker "d"', 'targets    = discovery.docker.c.targets', 'forward_to = []'),
    PROCESS, WRITE, RULES, FOUND,
  ];
  const files = sources.map((source, i) => file(`${i}.alloy`, source));
  const w = new Wiring(files);
  const edges = componentEdges(components({ files }));
  const cut = (from: string, to: string) => content(w.disconnect(edges.find((e) => e.source === from && e.target === to)!));
  assert.equal(cut('loki.source.journal.j', 'loki.process.p'), sources[0].replace('loki.process.p.receiver, ', ''));
  assert.equal(cut('loki.relabel.r', 'loki.source.journal.j'), sources[0].replace('  relabel_rules = loki.relabel.r.rules\n', ''));
  assert.equal(cut('discovery.docker.c', 'loki.source.docker.d'), sources[1].replace('discovery.docker.c.targets', '[]'));
  assert.equal(cut('loki.process.p', 'loki.write.w'), PROCESS.replace('loki.write.w.receiver', ''));
});

test('the choices of a list are the blocks that offer the signal and close no loop', () => {
  const back = block('loki.relabel "back"', 'forward_to = [loki.process.p.receiver]');
  const files = [JOURNAL, PROCESS, WRITE, METRICS, back].map((source, i) => file(`${i}.alloy`, source));
  const forward = new Wiring(files);
  const [field] = createComponent(files[1].components[0]).references;
  assert.deepEqual(forward.choices('loki.process.p', field), ['loki.write.w.receiver']);
  assert.deepEqual(forward.choices('loki.process.new', field),
    ['loki.process.p.receiver', 'loki.write.w.receiver', 'loki.relabel.back.receiver']);
});

test('log lines that reach no loki.write are marked', () => {
  const to = (header: string, ...refs: string[]) => block(header, `forward_to = [${refs.join(', ')}]`);
  const w = wiring(
    to('loki.source.journal "ok"', 'loki.process.p.receiver'), PROCESS, WRITE,
    to('loki.source.journal "idle"'), to('loki.source.journal "dead"', 'loki.relabel.r.receiver'), RULES,
    to('loki.source.journal "echo"', 'loki.echo.e.receiver'), block('loki.echo "e"'),
    to('loki.source.journal "far"', 'otelcol.receiver.loki.o.receiver'), block('otelcol.receiver.loki "o"'),
    block('loki.source.journal "code"', 'forward_to = concat([])'), block('loki.future "f"'), METRICS,
  );
  assert.deepEqual([...w.sendsNowhere()], ['loki.source.journal.idle', 'loki.source.journal.dead', 'loki.source.journal.echo']);
});

test('a reference in another attribute stays text', () => {
  const files = [file('0.alloy', block('loki.write "w"', 'external_labels = local.file.a.content')), file('1.alloy', block('local.file "a"'))];
  const [edge] = componentEdges(components({ files }));
  assert.match(reason(new Wiring(files).disconnect(edge)), /not edited here/);
});
