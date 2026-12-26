import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editBlock, parseRegex, writeRegex } from './regex.ts';
import type { Block, BlockRegex } from './regex.ts';
import type { Path } from './regex-edit.ts';
import {
  addOr, addPicked, blockAt, describe, describeCount, freeName, hidden, insert, move, OFFERS, pickedOffers, remove, removeVariant, replace, search, setCapture, show,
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

/** The expression after the pieces of `line` were picked one after another. */
function fromPieces(line: string, pieces: [string, string][], wholeValue = false): string {
  let variants: Block[][] = [[]];
  let selected: Path | undefined;
  let from = 0;
  for (const [text, name] of pieces) {
    const start = line.indexOf(text, from);
    from = start + text.length;
    const { block } = pickedOffers(text, wholeValue).find((o) => o.name === name)!;
    ({ variants, at: selected } = addPicked(variants, selected, block, start === 0 && !wholeValue));
  }
  return written(variants);
}

test('a picked piece offers only blocks that match it', () => {
  const names = (text: string, wholeValue = false) => pickedOffers(text, wholeValue).map((o) => o.name);
  assert.deepEqual(names('42'), ['This text', 'A number', 'A word', 'Any text']);
  assert.deepEqual(names('eth0'), ['This text', 'A word', 'Any text']);
  assert.deepEqual(names('a b'), ['This text', 'Any text']);
  assert.deepEqual(names('a\nb'), ['This text']);
  assert.deepEqual(names('a\nb', true), ['This text', 'Any text']);
});

test('the block of each choice, and the line start', () => {
  assert.equal(fromPieces('42 x', [['42', 'This text']]), '^42');
  assert.equal(fromPieces('42 x', [['42', 'A number']]), '^\\d+');
  assert.equal(fromPieces('42 x', [['42', 'A word']]), '^\\S+');
  assert.equal(fromPieces('42 x', [['42', 'Any text']]), '^.*?');
  assert.equal(fromPieces('a 42', [['42', 'A number']]), '\\d+');
  assert.equal(fromPieces('42 x', [['42', 'A number']], true), '\\d+');
});

test('picked text is escaped and the expression matches its line', () => {
  const line = '[12:03] (eth0) a+b|c {1}\t$5 ^\\d. "x" end';
  const regex = fromPieces(line, [
    ['[', 'This text'], ['12', 'A number'], [':03] (', 'This text'], ['eth0', 'A word'], [') a+b|c {1}\t$5 ^\\d. ', 'This text'],
    ['"x"', 'Any text'], [' end', 'This text'],
  ]);
  assert.equal(regex, '^\\[\\d+:03\\] \\(\\S+\\) a\\+b\\|c \\{1\\}\\t\\$5 \\^\\\\d\\. .*? end');
  assert.match(line, new RegExp(regex));
  assert.ok(!('raw' in parseRegex(regex)));
});

test('a picked block goes after the selected one, else at the end', () => {
  const variants = read('a$|b');
  const digits: Block = { type: 'run', set: 'digits', count: '+' };
  assert.equal(written(addPicked(variants, undefined, digits, true).variants), 'a$|b\\d+');
  const after = addPicked(variants, [0, 0], digits, false);
  assert.deepEqual([written(after.variants), after.at], ['a\\d+$|b', [0, 1]]);
  // No anchor inside a group, even in an empty variant of it.
  const group = addOr(read('x'), [0, 0]);
  const inner = addPicked(group, undefined, digits, true);
  assert.equal(written(inner.variants), '(?:x|)\\d+');
});

test('a new captured value of stage.regex gets a name that is free', () => {
  const variants = (text: string) => (parseRegex(text) as { variants: Block[][] }).variants;
  assert.equal(freeName(variants('a(b)')), 'value');
  assert.equal(freeName(variants('(?P<value>a)(?:(?P<value2>b)c)')), 'value3');
});

test('a new captured value of stage.regex gets a name that is free', () => {
  assert.equal(freeName(read('a(b)')), 'value');
  assert.equal(freeName(read('(?P<value>a)(?:(?P<value2>b)c)')), 'value3');
});
