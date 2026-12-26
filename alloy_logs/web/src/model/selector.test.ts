import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SelectorField, stringLiteral } from './fields.ts';
import { alternatives, editLabel, editLine, newLabel, newLine, parseSelector, writeSelector } from './selector.ts';
import type { LineCondition, Selector } from './selector.ts';

const parsed = (text: string): Selector => {
  const selector = parseSelector(text);
  assert.ok(selector, text);
  assert.equal(writeSelector(selector), text);
  return selector;
};
const line = (filter: string) => parsed(`{a="b"} ${filter}`).lines[0];
const shape = ({ form, not, values, ignoreCase, wholeWords }: LineCondition) => ({ form, not, values, ignoreCase, wholeWords });
/** The condition written anew, without its source. */
const rewritten = (selector: Selector) => writeSelector({
  ...selector,
  labels: selector.labels.map((c) => editLabel(c, {})),
  lines: selector.lines.map((c) => editLine(c, {})),
});

test('label operators', () => {
  const { labels } = parsed('{a="1", b!="2", c=~"x.+", d!~"y", e=~"p|q(r|s)", f!~"t|u"}');
  assert.deepEqual(labels.map((c) => [c.name, c.op, c.values]), [
    ['a', '=', ['1']], ['b', '!=', ['2']], ['c', '=~', ['x.+']], ['d', '!~', ['y']], ['e', 'in', ['p', 'q(r|s)']],
    ['f', 'out', ['t', 'u']],
  ]);
  // A part that is empty cannot be a chip.
  assert.equal(parsed('{a=~"x|"}').labels[0].op, '=~');
});

test('line forms', () => {
  const plain = { ignoreCase: false, wholeWords: false };
  assert.deepEqual(shape(line('|= "a.b"')), { ...plain, form: 'contains', not: false, values: ['a.b'] });
  assert.deepEqual(shape(line('!= "x"')), { ...plain, form: 'contains', not: true, values: ['x'] });
  assert.deepEqual(shape(line('|~ "(?i)a\\\\.b"')), { form: 'contains', not: false, values: ['a.b'], ignoreCase: true, wholeWords: false });
  assert.deepEqual(shape(line('!~ "(?i)\\\\b(warn(ing)?|timed out)\\\\b"')),
    { form: 'words', not: true, values: ['warn(ing)?', 'timed out'], ignoreCase: true, wholeWords: true });
  assert.deepEqual(shape(line('|~ "(?i)(a|b)"')), { form: 'words', not: false, values: ['a', 'b'], ignoreCase: true, wholeWords: false });
  assert.deepEqual(shape(line('|~ "\\\\b(a)\\\\b"')), { form: 'words', not: false, values: ['a'], ignoreCase: false, wholeWords: true });
  assert.deepEqual(shape(line('|~ "^(\\\\[W\\\\] |WARN[|)]: |x)"')),
    { ...plain, form: 'starts', not: false, values: ['\\[W\\] ', 'WARN[|)]: ', 'x'] });
  assert.deepEqual(shape(line('!~ "^CRITICAL:"')), { ...plain, form: 'starts', not: true, values: ['CRITICAL:'] });
});

test('a regex stays one when a form would not write it back', () => {
  for (const regex of [
    '^a|^b|\\nTraceback ', '(a|b)', '^(a)', '^(a|)', '^(?i)a', '^(?:a|b)x|y', '\\b(a|b)', '(?i)a.b', '(?i)', '(a)(b)', '^', 'x+',
  ]) {
    const condition = line(`|~ ${JSON.stringify(regex)}`);
    assert.deepEqual([condition.form, condition.values], ['regex', [regex]], regex);
  }
});

test('every form is written back with the same regex', () => {
  for (const filter of [
    '|= "a.b"', '!= "x"', '|~ "(?i)a\\\\.b\\\\[1\\\\]"', '!~ "(?i)\\\\b(a|b c)\\\\b"', '|~ "(?i)(a|b)"',
    '|~ "^(a|b(c|d))"', '!~ "^abc"', '|~ "x+"', '|~ "^(a|b)$"',
  ]) {
    assert.equal(rewritten(parsed(`{a="b"} ${filter}`)), `{a="b"} ${filter}`);
  }
  assert.equal(rewritten(parsed('{a="1", b=~"p|q"}')), '{a="1", b=~"p|q"}');
});

test('quoting of LogQL strings', () => {
  const selector = parsed('{a="say \\"hi\\"", b=`C:\\dir`} |= "\\u203a \\x41\\101\\t"');
  assert.deepEqual(selector.labels.map((c) => c.values[0]), ['say "hi"', 'C:\\dir']);
  assert.equal(selector.lines[0].values[0], '› AA\t');
  const written = writeSelector({ ...selector, lines: [editLine(selector.lines[0], { values: ['a"b\\c`d\n'] })] });
  assert.equal(written, '{a="say \\"hi\\"", b=`C:\\dir`} |= "a\\"b\\\\c\\x60d\\n"');
  assert.equal(parseSelector(written)!.lines[0].values[0], 'a"b\\c`d\n');
});

test('quoting of the Alloy string', () => {
  const field = new SelectorField('selector', { hint: '' });
  const text = '{a="b"} |~ "^\\\\d+ \\u203a"';
  assert.equal(field.write({ text, expression: false }, '`{a="b"}`'), `\`${text}\``);
  assert.equal(stringLiteral(field.write({ text, expression: false }, '"x"')), text);
});

test('an edit rewrites only the edited condition', () => {
  const text = '{ a="\\u0031" ,b =~ "x|y" }  |~ "^\\u203a" != "z"';
  const selector = parsed(text);
  assert.equal(writeSelector({ ...selector, labels: [selector.labels[0], editLabel(selector.labels[1], { values: ['x', 'w'] })] }),
    '{ a="\\u0031" ,b=~"x|w" }  |~ "^\\u203a" != "z"');
  assert.equal(writeSelector({ ...selector, lines: [selector.lines[0], editLine(selector.lines[1], { not: false })] }),
    '{ a="\\u0031" ,b =~ "x|y" }  |~ "^\\u203a" |= "z"');
  assert.equal(writeSelector({ ...selector, labels: [selector.labels[1]], lines: [] }), '{ b =~ "x|y" }');
});

test('conditions that are not filled in are not written', () => {
  const blank = parsed('');
  assert.equal(writeSelector({ ...blank, labels: [newLabel()], lines: [newLine()] }), '');
  assert.equal(writeSelector({ ...blank, labels: [{ ...newLabel(), name: 'job' }] }), '{job=""}');
  const selector = parsed('{a="b"}');
  assert.equal(writeSelector({ ...selector, labels: [...selector.labels, newLabel()], lines: [newLine()] }), '{a="b"}');
  assert.equal(writeSelector({ ...selector, lines: [{ ...newLine(), values: ['x'] }] }), '{a="b"} |= "x"');
});

test('a change of the form carries over what was typed', () => {
  const starts = line('|~ "^(a|b)"');
  assert.deepEqual(editLine(starts, { form: 'regex' }).values, ['^(a|b)']);
  assert.deepEqual(editLine(line('|~ "x|y"'), { form: 'starts' }).values, ['x', 'y']);
  assert.deepEqual(editLine(starts, { form: 'contains' }).values, ['a|b']);
  assert.equal(writeSelector({ ...parsed('{a="b"}'), lines: [editLine(starts, { form: 'words' })] }),
    '{a="b"} |~ "(?i)\\\\b(a|b)\\\\b"');
  // One variant with a top-level | keeps its meaning.
  assert.equal(writeSelector({ ...parsed('{a="b"}'), lines: [{ ...starts, source: undefined, values: ['x|y'] }] }),
    '{a="b"} |~ "^(x|y)"');
  const [label] = parsed('{a=~"p|q"}').labels;
  assert.deepEqual(editLabel(label, { op: '=' }).values, ['p|q']);
  assert.deepEqual(editLabel(editLabel(label, { op: '=' }), { op: 'out' }).values, ['p', 'q']);
});

test('no builder for anything else', () => {
  for (const text of [
    '{a="b"} |> "x"', '{a="b"} !> "x"', '{a="b"} |= ip("1.2.3.4")', '{a="b"} |= "x" or "y"', '{a="b"} | json',
    '{a="b"} | level="x"', '{a="b"', '{a="b",}', '{a="b" c="d"}', '{a=b}', 'rate({a="b"}[1m])', '{a="b"} |= "x', ' {a="b"}',
    '{a="\\q"}', '{a="\\xff"}', '{a="b"} # c',
  ]) {
    assert.equal(parseSelector(text), undefined, text);
  }
  assert.equal(alternatives('a('), undefined);
});

test('the field needs a label condition', () => {
  const field = new SelectorField('selector', { hint: '' });
  const check = (text: string) => field.check({ text, expression: false });
  assert.match(check('{} |= "x"')!, /label condition/);
  assert.equal(check('{a="b"}'), undefined);
  assert.equal(check('{a="b"} | json'), undefined);
});

const dir = process.env['ALLOY_CONFIG_DIR'];
test('the selectors of real files', { skip: !dir && 'ALLOY_CONFIG_DIR is not set' }, () => {
  const files = (readdirSync(dir!, { recursive: true }) as string[])
    .map((name) => join(dir!, name)).filter((path) => path.endsWith('.alloy') && statSync(path).isFile());
  let count = 0;
  let conditions = 0;
  const forms: Record<string, number> = {};
  for (const path of files) {
    for (const [, literal] of readFileSync(path, 'utf8').matchAll(/^\s*selector\s*=\s*(`[^`]*`|"(?:\\.|[^"\\])*")/gm)) {
      const text = stringLiteral(literal);
      // Messages name the place only: the selectors are the user's.
      const selector = text === undefined ? undefined : parseSelector(text);
      count++;
      assert.ok(selector, `selector ${count} of ${path} does not parse`);
      assert.ok(writeSelector(selector) === text, `selector ${count} of ${path} is not written back unchanged`);
      for (const condition of selector.lines) forms[condition.form] = (forms[condition.form] ?? 0) + 1;
      conditions += selector.labels.length + selector.lines.length;
      // An edit of nothing but the source gives a selector with the same conditions.
      const again = parseSelector(rewritten(selector));
      const bare = (s: Selector) => JSON.stringify([s.labels.map((c) => [c.name, c.op, c.values]), s.lines.map(shape)]);
      assert.ok(again && bare(again) === bare(selector), `selector ${count} of ${path} changes when written anew`);
    }
  }
  assert.ok(count, 'no selector found');
  console.log(`selectors: ${count}, conditions: ${conditions}, line forms: ${JSON.stringify(forms)}`);
});
