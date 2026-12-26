import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editBlock, parseRegex, writeRegex } from './regex.ts';
import type { Block, BlockRegex } from './regex.ts';
import {
  addOr, blockAt, describe, describeCount, hidden, insert, move, OFFERS, remove, removeVariant, replace, search, setCapture, show,
} from './regex-edit.ts';

const read = (regex: string) => (parseRegex(regex) as BlockRegex).variants;
const written = (variants: Block[][]) => writeRegex({ ignoreCase: false, variants });

test('a change rewrites only what it touches', () => {
  const variants = read('^a\\x41 (?:b\\.c|\\d+)!$');
  const text = blockAt(variants, [0, 2, 0, 0])!;
  assert.equal(written(replace(variants, [0, 2, 0, 0], editBlock(text, { count: '?' } as Partial<Block>))),
    '^a\\x41 (?:(?:b\\.c)?|\\d+)!$');
  assert.equal(written(insert(variants, [0, 2, 1, 1], { type: 'end' })), '^a\\x41 (?:b\\.c|\\d+$)!$');
  assert.equal(written(remove(variants, [0, 1])), '^(?:b\\.c|\\d+)!$');
  assert.equal(written(move(variants, [0, 3], -1)), '^a\\x41 !(?:b\\.c|\\d+)$');
});

test('or', () => {
  const variants = read('a\\d');
  assert.equal(written(addOr(variants, [0, 1])), 'a(?:\\d|)');
  assert.equal(written(addOr(read('(?:x+|y)'), [0, 0])), '(?:x+|y|)');
  assert.equal(written(addOr(read('(a|b)'), [0, 0])), '(a|b|word)');
});

test('a variant goes, and a group that says nothing with it', () => {
  assert.equal(written(removeVariant(read('a(?:b+|\\d)c'), [0, 1], 0)), 'a\\dc');
  assert.equal(written(removeVariant(read('(b+|\\d)'), [0, 0], 1)), '(b+)');
  assert.equal(written(removeVariant(read('(?:b+|\\d)?'), [0, 0], 1)), '(?:b+)?');
  assert.equal(written(removeVariant(read('a|b'), [], 0)), 'b');
});

test('capture', () => {
  assert.equal(written(setCapture(read('a\\d+'), [0, 1], '')), 'a(\\d+)');
  assert.equal(written(setCapture(read('a(\\d+)'), [0, 1], 'n')), 'a(?P<n>\\d+)');
  assert.equal(written(setCapture(read('a(?<n>\\d+)'), [0, 1], 'm')), 'a(?<m>\\d+)');
  assert.equal(written(setCapture(read('a(\\d+)'), [0, 1], null)), 'a\\d+');
  assert.equal(written(setCapture(read('(a|b)'), [0, 0], null)), '(?:a|b)');
  assert.equal(written(setCapture(read('(x+|y)'), [0, 0], null)), '(?:x+|y)');
  assert.equal(written(setCapture(read('(\\d)+'), [0, 0], null)), '(?:\\d)+');
});

test('names', () => {
  assert.equal(describeCount('{2,}?'), '2 or more, as few as possible');
  assert.equal(describeCount('{3}'), '3 times');
  assert.deepEqual(describe(read('[^\\s"a-z]+')[0][0]), { kind: 'all except · one or more', value: 'space  "  a-z' });
  assert.deepEqual(describe(read('a\\n\\t')[0][0]), { kind: 'text', value: 'a⏎⇥' });
  assert.equal(hidden(show('a\n\t\r\x1b')), 'a\n\t\r\x1b');
});

test('every offered block can be written and read back', () => {
  for (const { name, make } of OFFERS) {
    const code = written([[make()]]);
    assert.ok(!('raw' in parseRegex(code)), `${name}: ${code}`);
    assert.ok(describe(make()).kind, name);
  }
  assert.deepEqual(search('UNLOAD').map((o) => o.name), ['One of words']);
});
