import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROOT_DOC, createComponent } from './component.ts';
import { BUTTONS, INPUTS, LINES, NOWHERE, PENDING } from './controls.ts';
import type { BlockDoc } from './doc.ts';
import { explain } from './explain.ts';
import { ACTION_HINTS, RULE_FIELDS } from './rule.ts';
import { STAGES, createStage } from './stage.ts';

const said = (hint: string | undefined, where: string) => assert.ok(hint && hint.length > 5, `no hint: ${where}`);

test('every declared block and attribute has a hint', () => {
  const seen = new Set<BlockDoc>();
  const walk = (doc: BlockDoc, path: string) => {
    if (seen.has(doc)) return;
    seen.add(doc);
    for (const [name, hint] of Object.entries(doc.attrs ?? {})) said(hint, `${path} ${name}`);
    for (const [name, block] of Object.entries(doc.blocks ?? {})) {
      said(block.hint, `${path} ${name}`);
      walk(block, `${path} ${name}`);
    }
  };
  walk(ROOT_DOC, '');
});

test('every field, action and control has a hint', () => {
  for (const [name, declaration] of Object.entries(ROOT_DOC.blocks!)) {
    if (name.startsWith('stage.')) continue;
    const data = { id: '', name, label: '', comment: '', commentStart: 0, line: 0, start: 0, end: 0, raw: '', args: [], stages: [], refs: [], rules: [] };
    const block = createComponent(data);
    assert.equal(block.hint, declaration.hint);
    for (const field of block.fields) said(field.hint, `${name} ${field.name}`);
  }
  for (const field of RULE_FIELDS) said(field.hint, field.name);
  for (const [name, hint] of Object.entries(ACTION_HINTS)) said(hint, name);
  for (const button of Object.values(BUTTONS)) said(button.hint('rule'), button.label);
  for (const [name, hint] of Object.entries(INPUTS)) said(hint, name);
  for (const line of Object.values(LINES)) said(line.legend, line.label);
  said(PENDING, 'pending');
  said(NOWHERE.hint, NOWHERE.label);
});

test('a stage without a declaration still has a hint', () => {
  const data = { type: 'future', comment: '', commentStart: 0, line: 0, start: 0, end: 0, raw: '', args: [], stages: [] };
  said(createStage(data).hint, 'future');
  assert.equal(createStage({ ...data, type: 'drop' }).hint, STAGES.drop.hint);
});

/** The explained parts of a text, as `part: hint`. */
const terms = (text: string) => explain(text).map((t) => [text.slice(t.from, t.to), t.hint] as const);
const names = (text: string) => terms(text).map(([part]) => part);

test('explains blocks, attributes and references', () => {
  const source = [
    'loki.source.journal "host" {',
    '\t// path = "/x" is only a comment',
    '\tmax_age       = "12h"',
    '\tlabels        = { job = "path = x" }',
    '\trelabel_rules = loki.relabel.push.rules',
    '\tforward_to    = [loki.write.default.receiver]',
    '}',
  ].join('\n');
  assert.deepEqual(names(source), [
    'loki.source.journal', 'max_age', 'labels', 'relabel_rules', 'loki.relabel.push.rules', 'forward_to',
    'loki.write.default.receiver',
  ]);
  assert.match(terms(source)[4][1], /loki\.relabel is its type, push its label, rules/);
});

test('explains nested blocks by where they are', () => {
  const write = 'loki.write "d" {\n\tendpoint {\n\t\turl = sys.env("URL")\n\t\tbasic_auth { username = "u" }\n\t}\n}';
  assert.deepEqual(names(write), ['loki.write', 'endpoint', 'url', 'basic_auth', 'username']);
  const stage = 'stage.match {\n\tselector = "{a=\\"b\\"}"\n\n\tstage.drop {\n\t\tsource = "x"\n\t}\n}';
  assert.deepEqual(names(stage), ['stage.match', 'selector', 'stage.drop', 'source']);
});

test('leaves unknown blocks alone, but not their references', () => {
  assert.deepEqual(
    names('local.file "t" {\n\tfilename = "/x"\n\tpoll { url = local.file.a.content }\n}'),
    ['local.file.a.content'],
  );
});
