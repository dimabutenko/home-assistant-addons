import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beginningRegex, matchedPart, splitParts, withVariant } from './sample.ts';
import { alternatives, newLine, parseSelector, regexOf, writeSelector } from './selector.ts';

test('the parts of a beginning: numbers vary, words are as written', () => {
  const parts = splitParts('[12:03] eth0 link_down: ');
  assert.deepEqual(parts.map((p) => [p.text, p.kind, p.any]), [
    ['[', 'text', false], ['12', 'number', true], [':', 'text', false], ['03', 'number', true], ['] ', 'text', false],
    ['eth', 'word', false], ['0', 'number', true], [' ', 'text', false], ['link_down', 'word', false], [': ', 'text', false],
  ]);
  assert.equal(beginningRegex(parts), '\\[\\d+:\\d+\\] eth\\d+ link_down: ');
});

test('a word can be any word and a number exactly this', () => {
  const parts = splitParts('WARNING 42 ');
  parts[0].any = true;
  parts[2].any = false;
  assert.equal(beginningRegex(parts), '\\S+ 42 ');
  assert.equal(matchedPart(parts, 'ERROR 42 x'), 'ERROR 42 ');
  assert.equal(matchedPart(parts, 'ERROR 43 x'), undefined);
});

test('every character of a regex is escaped', () => {
  const beginning = '\\.+*?()|[]{}^$ \\Q \\d "`';
  const parts = splitParts(beginning);
  const regex = beginningRegex(parts);
  assert.equal(regex, '\\\\\\.\\+\\*\\?\\(\\)\\|\\[\\]\\{\\}\\^\\$ \\\\Q \\\\d "`');
  assert.equal(matchedPart(parts, beginning + ' tail'), beginning);
  assert.deepEqual(alternatives(regex), [regex]);
});

test('the regex matches its own sample, whatever may vary', () => {
  const lines = ['', 'Dec 26 12:00:01 host sshd[123]: Failed password', 'ошибка №5: дверь\topen', 'a\u00a0b 😀 x\ny',
    '\x1b[32mINFO\x1b[0m  x', '10.0.0.1 - - "GET / HTTP/1.1" 200'];
  for (const line of lines) {
    for (let end = 1; end <= line.length; end++) {
      const beginning = line.slice(0, end);
      for (const any of [false, true]) {
        const parts = splitParts(beginning).map((p) => ({ ...p, any: p.kind === 'text' ? false : any }));
        assert.ok(matchedPart(parts, line) !== undefined, `${JSON.stringify(beginning)} ${any}`);
      }
      assert.equal(splitParts(beginning).map((p) => p.text).join(''), beginning);
    }
  }
});

test('any word takes what Go takes: a no-break space is a part of it', () => {
  const parts = splitParts('a');
  parts[0].any = true;
  assert.equal(matchedPart(parts, 'x\u00a0y z'), 'x\u00a0y');
});

test('the variant goes into the selector and is read back', () => {
  const variant = beginningRegex(splitParts('a (1) | `x` '));
  const line = { ...newLine(), form: 'starts' as const, values: withVariant([''], variant) };
  const selector = parseSelector('{a="b"}')!;
  const read = parseSelector(writeSelector({ ...selector, lines: [line] }))!;
  assert.deepEqual([read.lines[0].form, read.lines[0].values], ['starts', [variant]]);
  const two = { ...line, values: withVariant(line.values, 'c\\|d') };
  assert.deepEqual(parseSelector(writeSelector({ ...selector, lines: [two] }))!.lines[0].values, [variant, 'c\\|d']);
  assert.equal(regexOf(two), `^(${variant}|c\\|d)`);
});

test('a new beginning takes the place of an empty one', () => {
  assert.deepEqual(withVariant([''], 'a'), ['a']);
  assert.deepEqual(withVariant(['x', ''], 'a'), ['x', 'a']);
  assert.deepEqual(withVariant(['x'], 'a'), ['x', 'a']);
});
