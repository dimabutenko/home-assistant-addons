import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capturedValues, entryParts, pastedLines, segments, filtered } from './match.ts';

const shown = (all: ReturnType<typeof segments>) =>
  all.map((s) => (s.captured ? `{${s.text}}` : s.matched ? `[${s.text}]` : s.text)).join('');

test('pasted lines', () => {
  assert.deepEqual(pastedLines('a b\r\n\n c\n'), ['a b', ' c']);
  assert.deepEqual(pastedLines(''), []);
});

test('the match and the captured pieces are cut out of the line', () => {
  assert.equal(shown(segments('at ERROR 42.', [3, 11], [[3, 8], null, [9, 11]])), 'at {ERROR}[ ]{42}.');
  assert.equal(shown(segments('abc', null)), 'abc');
  assert.deepEqual(segments('', [0, 0]), []);
});

test('positions of a line that is not ASCII', () => {
  // As the backend answers for "ошибка (\d)": UTF-16, the emoji is two units.
  assert.equal(shown(segments('я😀 ошибка 7', [4, 12], [[11, 12]])), 'я😀 [ошибка ]{7}');
});

test('nested pieces and captured values', () => {
  assert.equal(shown(segments('abc', [0, 3], [[0, 3], [1, 2]])), '{a}{b}{c}');
  assert.deepEqual(capturedValues('ERROR 42', ['level', '', ''], [[0, 5], null, [6, 8]]),
    [{ name: 'level', value: 'ERROR' }, { name: '3', value: '42' }]);
});

test('lines of multiline: a start, what is joined to it, and what comes before the first one', () => {
  assert.deepEqual(entryParts([false, true, false, false, true]), ['alone', 'start', 'joined', 'joined', 'start']);
  assert.deepEqual(entryParts([false, false]), ['alone', 'alone']);
});

test('a line passes when all its line filters hold', () => {
  const filters = [{ number: 1, not: false, regex: 'a' }, { number: 3, not: true, regex: 'b' }];
  const replies = [
    { names: [], lines: [{ match: [0, 1] as [number, number] }, { match: null }] },
    { names: [], lines: [{ match: null }, { match: [2, 3] as [number, number] }] },
  ];
  assert.deepEqual(filtered(2, filters, replies), [
    { passes: true, spans: [[0, 1]], why: [] },
    { passes: false, spans: [], why: ['condition 1 does not match', 'condition 3 matches, and must not'] },
  ]);
  assert.deepEqual(filtered(1, [], []), [{ passes: true, spans: [], why: [] }]);
});
