import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SelectorField, stringLiteral } from './fields.ts';
import { edit, newLabel, newLine, parseSelector, readSelector, writeSelector } from './selector.ts';
import type { LineCondition, Selector } from './selector.ts';

const parsed = (text: string): Selector => {
  const selector = parseSelector(text);
  assert.ok(selector, text);
  assert.equal(writeSelector(selector), text);
  return selector;
};
const line = (filter: string) => parsed(`{a="b"} ${filter}`).lines[0];
const shape = ({ not, regex }: LineCondition) => ({ not, regex });
/** The condition written anew, without its source. */
const rewritten = (selector: Selector) => writeSelector({
  ...selector,
  labels: selector.labels.map((c) => ({ ...c, source: undefined })),
  lines: selector.lines.map((c) => ({ ...c, source: undefined })),
});

test('label operators', () => {
  const { labels } = parsed('{a="1", b!="2", c=~"x.+", d!~"y", e=~"p|q"}');
  assert.deepEqual(labels.map((c) => [c.name, c.op, c.value]),
    [['a', '=', '1'], ['b', '!=', '2'], ['c', '=~', 'x.+'], ['d', '!~', 'y'], ['e', '=~', 'p|q']]);
});

test('line filters are read as regexes', () => {
  assert.deepEqual(shape(line('|= "a.b(1)"')), { not: false, regex: 'a\\.b\\(1\\)' });
  assert.deepEqual(shape(line('!= "x"')), { not: true, regex: 'x' });
  assert.deepEqual(shape(line('|~ "(?i)^a|b"')), { not: false, regex: '(?i)^a|b' });
  assert.deepEqual(shape(line('!~ "x+"')), { not: true, regex: 'x+' });
});

test('one piece of text is written as a text filter, anything else as a regex', () => {
  const written = (regex: string, not = false) => writeSelector({ ...parsed('{a="b"}'), lines: [{ regex, not }] }).slice('{a="b"} '.length);
  assert.equal(written('a\\.b \\[1\\]'), '|= "a.b [1]"');
  assert.equal(written('x', true), '!= "x"');
  assert.equal(written('end\\n\\tnext'), '|= "end\\n\\tnext"');
  for (const regex of ['x+', '^x', 'a|b', '(?i)x', 'a.b', '(a)', 'x?', '(']) {
    assert.equal(written(regex), `|~ ${JSON.stringify(regex)}`, regex);
    assert.equal(written(regex, true), `!~ ${JSON.stringify(regex)}`, regex);
  }
});

test('every filter is written back with the same regex', () => {
  for (const filter of ['|= "a.b"', '!= "x *[y]"', '|~ "(?i)a\\\\.b"', '!~ "(?i)\\\\b(a|b c)\\\\b"', '|~ "^(a|b(c|d))"', '|~ "x+"']) {
    assert.equal(rewritten(parsed(`{a="b"} ${filter}`)), `{a="b"} ${filter}`);
  }
  assert.equal(rewritten(parsed('{a="1", b=~"p|q"}')), '{a="1", b=~"p|q"}');
});

test('quoting of LogQL strings', () => {
  const selector = parsed('{a="say \\"hi\\"", b=`C:\\dir`} |= "\\u203a \\x41\\101\\t"');
  assert.deepEqual(selector.labels.map((c) => c.value), ['say "hi"', 'C:\\dir']);
  assert.equal(selector.lines[0].regex, '› AA\t');
  const written = writeSelector({ ...selector, lines: [edit(selector.lines[0], { regex: 'a"b\\\\c`d\n' })] });
  assert.equal(written, '{a="say \\"hi\\"", b=`C:\\dir`} |= "a\\"b\\\\c\\x60d\\n"');
  assert.equal(parseSelector(written)!.lines[0].regex, 'a"b\\\\c`d\n');
});

test('quoting of the Alloy string', () => {
  const field = new SelectorField('selector', { hint: '' });
  const text = '{a="b"} |~ "^\\\\d+ \\u203a"';
  assert.equal(field.write({ text, expression: false }, '`{a="b"}`'), `\`${text}\``);
  assert.equal(stringLiteral(field.write({ text, expression: false }, '"x"')), text);
});

test('an edit rewrites only the edited condition', () => {
  const text = '{ a="\\u0031" ,b =~ "x|y" }  |~ "^\\u203a" |~ "z"';
  const selector = parsed(text);
  const [a, b] = selector.labels;
  const [first, second] = selector.lines;
  assert.equal(writeSelector({ ...selector, labels: [a, edit(b, { value: 'x|w' })] }),
    '{ a="\\u0031" ,b=~"x|w" }  |~ "^\\u203a" |~ "z"');
  assert.equal(writeSelector({ ...selector, lines: [first, edit(second, { not: true })] }),
    '{ a="\\u0031" ,b =~ "x|y" }  |~ "^\\u203a" != "z"');
  assert.equal(writeSelector({ ...selector, labels: [b], lines: [] }), '{ b =~ "x|y" }');
  // What it already says is no change.
  assert.equal(edit(second, { regex: 'z', not: false }), second);
});

test('conditions that are not filled in are not written', () => {
  const blank = parsed('');
  assert.equal(writeSelector({ ...blank, labels: [newLabel()], lines: [newLine()] }), '');
  assert.equal(writeSelector({ ...blank, labels: [{ ...newLabel(), name: 'job' }] }), '{job=""}');
  const selector = parsed('{a="b"}');
  assert.equal(writeSelector({ ...selector, labels: [...selector.labels, newLabel()], lines: [newLine()] }), '{a="b"}');
  assert.equal(writeSelector({ ...selector, lines: [{ ...newLine(), regex: 'x' }] }), '{a="b"} |= "x"');
});

test('anything else is not read, and the reason is said', () => {
  const reason = (text: string) => {
    assert.equal(parseSelector(text), undefined, text);
    return (readSelector(text) as { reason: string }).reason;
  };
  assert.match(reason('{a="b"} |= "x" or "y"'), /"or"/);
  assert.match(reason('{a="b"} |= ip("1.2.3.4")'), /ip\(\)/);
  assert.match(reason('{a="b"} |> "x"'), /pattern/);
  assert.match(reason('{a="b"} !> "x"'), /pattern/);
  assert.match(reason('{a="b"} | json'), /label filter or another stage/);
  assert.match(reason('{a="b"} | level="x"'), /label filter/);
  assert.match(reason('rate({a="b"}[1m])'), /begin with \{/);
  assert.match(reason(' {a="b"}'), /begin with \{/);
  for (const text of ['{a="b"', '{a="b",}', '{a="b" c="d"}', '{a=b}', '{a="\\q"}', '{a="\\xff"}']) assert.match(reason(text), /label condition/);
  for (const text of ['{a="b"} |= "x', '{a="b"} # c']) assert.match(reason(text), /not a line filter/);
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
  const operators: Record<string, number> = {};
  for (const path of files) {
    for (const [, literal] of readFileSync(path, 'utf8').matchAll(/^\s*selector\s*=\s*(`[^`]*`|"(?:\\.|[^"\\])*")/gm)) {
      const text = stringLiteral(literal);
      // Messages name the place only: the selectors are the user's.
      const selector = text === undefined ? undefined : parseSelector(text);
      count++;
      assert.ok(selector, `selector ${count} of ${path} does not parse`);
      assert.ok(writeSelector(selector) === text, `selector ${count} of ${path} is not written back unchanged`);
      for (const condition of selector.lines) {
        const op = condition.source!.slice(0, 2);
        operators[op] = (operators[op] ?? 0) + 1;
      }
      conditions += selector.labels.length + selector.lines.length;
      // An edit of nothing but the source gives a selector with the same conditions.
      const again = parseSelector(rewritten(selector));
      const bare = (s: Selector) => JSON.stringify([s.labels.map((c) => [c.name, c.op, c.value]), s.lines.map(shape)]);
      assert.ok(again && bare(again) === bare(selector), `selector ${count} of ${path} changes when written anew`);
    }
  }
  assert.ok(count, 'no selector found');
  console.log(`selectors: ${count}, conditions: ${conditions}, line filters: ${JSON.stringify(operators)}`);
});
