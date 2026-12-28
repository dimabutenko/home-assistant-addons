import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keep, MAX_CHARS, MAX_MESSAGES, refusal, split } from './live.ts';

test('whole messages and the beginning of the next one', () => {
  assert.deepEqual(split('entry: a\n|;|[IN] New Log:\n  Message: "b"\n|;|entry: c'),
    { messages: ['entry: a', '[IN] New Log:\n  Message: "b"'], rest: 'entry: c' });
  assert.deepEqual(split('x|;|'), { messages: ['x'], rest: '' });
  assert.deepEqual(split('|;|x|;||;|'), { messages: ['x'], rest: '' });
  assert.equal(split('x'.repeat(MAX_CHARS + 1)).rest, '');
});

test('newest first, numbered, limited by count and size', () => {
  const two = keep(keep([], ['a', 'b']), ['c']);
  assert.deepEqual(two, [{ number: 3, text: 'c' }, { number: 2, text: 'b' }, { number: 1, text: 'a' }]);
  const many = keep(two, Array.from({ length: MAX_MESSAGES }, (_, i) => String(i)));
  assert.equal(many.length, MAX_MESSAGES);
  assert.equal(many[0].number, MAX_MESSAGES + 3);
  assert.equal(many.at(-1)!.text, '0');
  const big = 'x'.repeat(MAX_CHARS / 2);
  assert.equal(keep([], [big, big, big]).length, 2);
  assert.equal(keep([], ['y'.repeat(MAX_CHARS + 5)])[0].text.length, MAX_CHARS);
});

test('live debugging off is told apart', () => {
  assert.match(refusal('the live debugging service is disabled. Check the documentation'), /add-on option live_debugging/);
  assert.equal(refusal('the component "loki.write" does not support live debugging'),
    'The stream cannot be read: the component "loki.write" does not support live debugging');
});
