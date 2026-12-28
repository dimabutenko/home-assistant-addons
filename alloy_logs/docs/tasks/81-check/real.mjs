// Make blocks from real files with the model of the page and the backend. Nothing of the files is committed.
// Usage: node real.mjs <copy of the config folder, is changed> <empty work folder> <backend exe> [run length]
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import {
  checkBody, checkPlaces, definitionText, findPlaces, lostComments, parse, propose, replaced, useText,
} from '../../../web/src/model/make.ts';
import { indentUnit } from '../../../web/src/model/lines.ts';
import { ByteText } from '../../../web/src/model/splice.ts';

const [config, work, backend] = process.argv.slice(2);
const longest = Number(process.argv[5] ?? 3);
const API = 'http://127.0.0.1:12431/api/';
const ALLOY = process.env.ALLOY ?? 'C:/Program Files/GrafanaLabs/Alloy/alloy-windows-amd64.exe';
for (const name of ['running', 'before', 'after']) mkdirSync(`${work}/${name}`, { recursive: true });
cpSync(config, `${work}/running`, { recursive: true });
const run = (...args) => {
  const done = spawnSync(args[0], args.slice(1), { encoding: 'utf8' });
  if (done.status) throw new Error(done.stderr || done.stdout);
};
run(backend, 'expand', config, `${work}/before`);

// Stands in for the reload of Alloy.
const alloy = createServer((_, response) => response.end('[]')).listen(12433, '127.0.0.1');
const server = spawn(backend, ['-listen', '127.0.0.1:12431', '-config', config, '-running', `${work}/running`, '-editable',
  '-backups', `${work}/backups`, '-alloy', ALLOY, '-reload-url', 'http://127.0.0.1:12433/-/reload',
  '-alloy-url', 'http://127.0.0.1:12433'], { stdio: 'ignore' });

const post = async (path, body, method = 'POST') => {
  const response = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json' }, body });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error);
  return json;
};
const siblings = (stages) => [stages, ...stages.flatMap((s) => (s.stages.length ? siblings(s.stages) : []))];

/** The block of one sample: without slots, or with a slot in every gap. */
async function make(file, component, selected, slotted) {
  const bytes = new ByteText(file.source);
  const unit = indentUnit(file.source.split('\n'));
  const { sample, places } = findPlaces(component.stages, selected, (from, to) => bytes.text(from, to));
  const proposal = propose(sample, places);
  const choices = { title: 'Block', params: {}, slots: slotted ? Object.fromEntries(proposal.gaps.map((g) => [g.id, g.name])) : {} };
  const definition = definitionText(sample, proposal, choices, unit);
  const uses = places.map((_, i) => useText('check', sample, places, i, proposal, choices, unit));
  const { files } = await post('expand', checkBody('check', definition, file.name, uses));
  const differences = checkPlaces(files[file.name], places);
  const equal = places.map((place, i) => ({ place, use: uses[i] })).filter((_, i) => !differences[i]);
  return { sample, places, proposal, choices, definition, differences, equal };
}

try {
  let pipeline;
  for (let i = 0; i < 100 && !pipeline; i++) {
    await new Promise((r) => setTimeout(r, 100));
    pipeline = await fetch(`${API}pipeline`).then((r) => r.json()).catch(() => undefined);
  }
  const results = [];
  const failed = {};
  for (const file of pipeline.files) {
    for (const component of file.components.filter((c) => c.name === 'loki.process')) {
      for (const list of siblings(component.stages)) {
        for (let n = 1; n <= Math.min(longest, list.length); n++) {
          for (let i = 0; i + n <= list.length; i++) {
            for (const slotted of [false, true]) {
              try {
                const block = await make(file, component, list.slice(i, i + n).map((s) => s.start), slotted);
                if (slotted && !block.proposal.gaps.length) continue;
                const stages = block.equal.reduce((sum, e) => sum + e.place.nodes.length, 0);
                results.push({ file, component, block, n, slotted, stages, bytes: block.equal.reduce((s, e) => s + e.place.text.length, 0) });
              } catch (e) {
                const message = e.message.replace(/\d+/g, 'N').slice(0, 160);
                failed[message] = (failed[message] ?? 0) + 1;
              }
            }
          }
        }
      }
    }
  }
  console.log('samples tried:', results.length, 'failed:', failed);
  // The block which replaces the most text, per process.
  results.sort((a, b) => b.bytes - a.bytes);
  const best = new Map();
  for (const r of results) if (r.block.equal.length > 1 && !best.has(r.component.id)) best.set(r.component.id, r);
  for (const [id, { block, n, slotted }] of best) {
    console.log(`${id}: sample of ${n} at line ${block.sample.line}${slotted ? ', with slots' : ''}: ${block.places.length} places found, `
      + `${block.equal.length} equal; ${block.proposal.params.length} parameters (${block.proposal.params.filter((p) => p.switch).length} switches), `
      + `${block.proposal.gaps.length} gaps; ${block.equal.flatMap((e) => lostComments(block.sample, e.place, block.proposal, block.choices)).length} comments lost`);
    const why = {};
    for (const d of block.differences.filter(Boolean)) {
      const kind = d.replace(/ is .*/, ' differs');
      why[kind] = (why[kind] ?? 0) + 1;
    }
    console.log('  left:', why);
  }

  // The joins of multiline entries: the sample of one match which most of them equal.
  const joins = results.filter((r) => r.n === 1 && /stage\.multiline/.test(r.block.sample.text) && r.block.sample.text.startsWith('stage.match'));
  const all = new Set(joins.map((r) => `${r.component.id} ${r.block.sample.line}`)).size;
  for (const slotted of [false, true]) {
    const [top] = joins.filter((r) => r.slotted === slotted).sort((a, b) => b.block.equal.length - a.block.equal.length);
    if (top) {
      console.log(`joins (${all} matches with multiline), one block${slotted ? ' with slots' : ''}: ${top.block.places.length} places found, `
        + `${top.block.equal.length} equal; ${top.block.proposal.params.length} parameters, ${top.block.proposal.gaps.length} gaps`);
    }
  }

  // Save the best ones, the files read again after each.
  let saved = 0;
  for (const [id, found] of best) {
    pipeline = await fetch(`${API}pipeline`).then((r) => r.json());
    const file = pipeline.files.find((f) => f.name === found.file.name);
    const component = file.components.find((c) => c.id === id);
    const at = siblings(component.stages).flat().find((s) => s.line === found.block.sample.line);
    const list = siblings(component.stages).find((l) => l.includes(at));
    const from = list.indexOf(at);
    const block = await make(file, component, list.slice(from, from + found.n).map((s) => s.start), found.slotted);
    const name = `block_${++saved}`;
    const uses = block.equal.map((e) => e.use.replace('"check"', `"${name}"`));
    await post('file', JSON.stringify({ files: [
      { name: `blocks/${name}.stages`, content: block.definition },
      { name: file.name, base: file.hash, content: replaced(file.source, block.equal.map((e) => e.place), uses) },
    ] }), 'PUT');
    console.log(`saved ${name} in ${file.name}: ${block.equal.length} places, ${file.source.split('\n').length} lines before`);
  }
  run(backend, 'expand', config, `${work}/after`);
  run(ALLOY, 'validate', `${work}/after`);
  console.log('alloy validate of the expansion: passed');
  const bare = (folder, name) => parse(readFileSync(`${folder}/${name}`, 'utf8').replace(/^(\S+ "\w+") \{/gm, 'stage.component {'));
  const { firstDifference } = await import('../../../web/src/model/make.ts');
  const differ = readdirSync(`${work}/before`).flatMap((name) => {
    const found = firstDifference(bare(`${work}/before`, name), bare(`${work}/after`, name));
    return found ? [`${name}: ${found}`] : [];
  });
  console.log(differ.length ? differ : 'the expansion after the saves equals the one before, comments and layout aside');
} finally {
  server.kill();
  alloy.close();
}
