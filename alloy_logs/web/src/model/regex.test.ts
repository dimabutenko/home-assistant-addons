import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { stringLiteral } from './fields.ts';
import { editBlock, looseDots, parseRegex, writeBlock, writeRegex } from './regex.ts';
import type { Block, BlockRegex } from './regex.ts';
import { parseSelector, regexOf } from './selector.ts';

const parsed = (text: string): BlockRegex => {
  const regex = parseRegex(text);
  assert.ok(!('raw' in regex), `${text}: ${'raw' in regex && regex.reason}`);
  assert.equal(writeRegex(regex), text);
  return regex;
};
/** The chain of an expression without alternatives, without the source texts. */
const bare = (value: unknown) => JSON.parse(JSON.stringify(value, (key, v) => (key === 'source' ? undefined : v)));
const chain = (text: string) => {
  const { variants } = parsed(text);
  assert.equal(variants.length, 1, text);
  return bare(variants[0]);
};
/** The expression with every block written anew. */
const anew = (variants: Block[][]): Block[][] => variants.map((blocks) => blocks.map((block) =>
  (block.type === 'group' ? { ...block, variants: anew(block.variants) } : editBlock(block, {}))));
const rewritten = (regex: BlockRegex) => writeRegex({ ...regex, variants: anew(regex.variants) });

const text = (value: string, count = '') => ({ type: 'text', text: value, count });
const run = (set: string, count = '', chars?: string) => ({ type: 'run', set, ...(chars === undefined ? {} : { chars }), count });
const any = (count = '') => ({ type: 'any', count });

test('text, with the characters that are not seen', () => {
  assert.deepEqual(chain('msg="a b"'), [text('msg="a b"')]);
  assert.deepEqual(chain('a\\.b\\[\\]\\n\\t\\r\\x1b\\x{41}\\101\\-'), [text('a.b[]\n\t\r\x1bAA-')]);
  assert.deepEqual(chain('ab?c{2}'), [text('a'), text('b', '?'), text('c', '{2}')]);
  assert.deepEqual(chain('\\Qa.b*\\E!'), [text('a.b*!')]);
  // A brace that is no repetition is a character, as in Go.
  assert.deepEqual(chain('a{,2}{x}'), [text('a{,2}{x}')]);
  assert.deepEqual(chain('é😀+'), [text('é'), text('😀', '+')]);
});

test('character runs and any character', () => {
  assert.deepEqual(chain('\\d+\\S*\\s?\\w{2,5}'), [run('digits', '+'), run('non-space', '*'), run('space', '?'), run('word', '{2,5}')]);
  assert.deepEqual(chain('[a-f\\d]+?[^"\\]]*[]x][[:alpha:]]'), [
    run('chars', '+?', 'a-f\\d'), run('except', '*', '"\\]'), run('chars', '', ']x'), run('chars', '', '[:alpha:]'),
  ]);
  assert.deepEqual(chain('\\D\\W\\pL\\p{Greek}'), [run('except', '', '\\d'), run('except', '', '\\w'), run('chars', '', '\\pL'), run('chars', '', '\\p{Greek}')]);
  assert.deepEqual(chain('\\d\\d-\\w\\w\\w\\d+'), [run('digits', '{2}'), text('-'), run('word', '{3}'), run('digits', '+')]);
  assert.deepEqual(chain('.*?x.'), [any('*?'), text('x'), any()]);
});

test('start, end and word boundary', () => {
  assert.deepEqual(chain('^\\berr\\b$'), [{ type: 'start' }, { type: 'boundary' }, text('err'), { type: 'boundary' }, { type: 'end' }]);
  assert.deepEqual(chain('\\Aa\\z'), [{ type: 'start' }, text('a'), { type: 'end' }]);
});

test('words, variants and pieces', () => {
  assert.deepEqual(chain('(?:LOAD|UNLOAD)'), [{ type: 'words', words: ['LOAD', 'UNLOAD'], capture: null, count: '' }]);
  assert.deepEqual(chain('(a|b)?(?P<level>I|W)'), [
    { type: 'words', words: ['a', 'b'], capture: '', count: '?' }, { type: 'words', words: ['I', 'W'], capture: 'level', count: '' },
  ]);
  assert.deepEqual(chain('(?:ab )?(\\d+)(?<id>\\S+)'), [
    { type: 'group', variants: [[text('ab ')]], capture: null, count: '?' },
    { type: 'group', variants: [[run('digits', '+')]], capture: '', count: '' },
    { type: 'group', variants: [[run('non-space', '+')]], capture: 'id', count: '', angle: true },
  ]);
  assert.deepEqual(chain('(?:x (?:a|b\\d)|)+'), [{
    type: 'group', capture: null, count: '+',
    variants: [[text('x '), { type: 'group', capture: null, count: '', variants: [[text('a')], [text('b'), run('digits')]] }], []],
  }]);
  // The alternatives of the whole expression.
  assert.deepEqual(bare(parsed('producer|name').variants), [[text('producer')], [text('name')]]);
});

test('ignore case', () => {
  assert.equal(parsed('(?i)warn').ignoreCase, true);
  assert.equal(parsed('warn').ignoreCase, false);
  assert.equal(writeRegex({ ...parsed('a|b'), ignoreCase: true }), '(?i)a|b');
});

test('preset: line does not start with', () => {
  assert.deepEqual(chain('^[^\\s\\]\\})]'), [{ type: 'not-start', chars: '\\s\\]\\})' }]);
  // With a repetition it is more than that.
  assert.deepEqual(chain('^[^a]+'), [{ type: 'start' }, run('except', '+', 'a')]);
});

test('preset: exception line', () => {
  const regex = '^([A-Za-z_][\\w.]*(?:Error|Exit)(?::.*)?|end)$';
  const [start, group, end] = chain(regex);
  assert.deepEqual([start.type, group.variants[0], end.type], ['start', [{ type: 'exception', words: ['Error', 'Exit'] }], 'end']);
  assert.equal(chain('[A-Za-z_][\\w.]*(?:Error|Exit)(?::x)?').length, 4);
});

test('preset: date and time', () => {
  const date = (value: boolean, fraction = '') => ({ type: 'date', date: value, fraction });
  assert.deepEqual(chain('^\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d\\.\\d{3} x'), [{ type: 'start' }, date(true, '{3}'), text(' x')]);
  assert.deepEqual(chain('\\d\\d:\\d\\d:\\d\\d\\.\\d+'), [date(false, '+')]);
  assert.deepEqual(chain('\\d\\d:\\d\\d:\\d\\d'), [date(false)]);
  for (const regex of ['\\d\\d\\d:\\d\\d:\\d\\d', '\\d\\d:\\d\\d:\\d\\d\\d', '\\d\\d:\\d\\d:\\d\\d+']) {
    assert.ok(chain(regex).every((b: Block) => b.type !== 'date'), regex);
  }
});

test('what the blocks cannot say stays raw, with the reason', () => {
  for (const [regex, reason] of [
    ['(?s)a.b', /group form/], ['a(?i)b', /group form/], ['(?i:a)b', /group form/], ['(?=a)', /group form/],
    ['a(b', /not closed/], ['a)b', /extra/], ['[a', /not closed/], ['[]', /not closed/], ['[z-a]', /range/],
    ['[[:nope:]]', /class/], ['[\\b]', /not supported/], ['*a', /nothing to repeat/], ['a|{2}', /nothing to repeat/],
    ['a**', /repetition of/], ['a{2}{3}', /repetition of/], ['a{1001}', /1000/], ['a{3,2}', /swapped/], ['^*', /anchor/],
    ['a\\', /at the end/], ['\\1', /not supported/], ['\\B', /not supported/], ['\\Z', /not supported/], ['\\é', /not supported/],
    ['\\pa', /unknown Unicode/], ['\\p{Nope}', /unknown Unicode/], ['\\Qab\\E+', /\\Q/], ['(?:x(?:a|b(?:c|d))|y)', /nested/], ['a|(?:b(?:c|d)|e)', /nested/],
    ['('.repeat(100000), /./],
  ] as const) {
    const read = parseRegex(regex);
    assert.ok('raw' in read, regex);
    assert.match(read.reason, reason, regex);
    assert.equal(writeRegex(read), regex);
  }
});

test('two levels of "one of" are blocks; pieces around them do not count', () => {
  parsed('(?:x(?:a|b)|y)');
  parsed('a|(?:b|c\\d)');
  parsed('(?:(?:(?:a)?b)?c)?');
});

test('a block made from plain text escapes every regex character', () => {
  const value = '\\.+*?()|[]{}^$ -#\n\t\r\x1b\x00';
  const code = writeBlock({ type: 'text', text: value, count: '' });
  assert.ok(!/[\x00-\x1f]/.test(code));
  assert.deepEqual(chain(code), [text(value)]);
  assert.equal(writeBlock({ type: 'text', text: 'a.', count: '?' }), '(?:a\\.)?');
  assert.equal(writeBlock({ type: 'text', text: '.', count: '?' }), '\\.?');
  assert.equal(writeBlock({ type: 'words', words: ['a|b', 'c'], capture: null, count: '' }), '(?:a\\|b|c)');
});

test('written anew, the blocks say the same', () => {
  for (const regex of [
    '^BPF id=\\d+ op=(?:LOAD|UNLOAD)$', '(?i)(?P<level>\\[[CWNID]\\])[A-Z]*', '://[^\\s/:@]+:([^\\s@/]+)@', '(\\n+)$',
    '^\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d\\.\\d{3} ', '^[^\\s\\]]', '(?<name>x)(?:y z)?',
    '[A-Za-z_][\\w.]*(?:Error|Exit)(?::.*)?',
  ]) {
    assert.equal(rewritten(parsed(regex)), regex);
  }
  assert.equal(rewritten(parsed('\\d\\d\\-\\D')), '\\d{2}-[^\\d]');
});

test('an edit rewrites only its block', () => {
  // `\-` and `\d\d` would be written otherwise, so they show that their blocks are left alone.
  const regex = parsed('a\\-b \\d\\d (?:x\\-|\\d+ y\\-)z');
  const [first, digits, gap, group, last] = regex.variants[0];
  assert.equal(group.type, 'group');
  if (group.type !== 'group' || digits.type !== 'run') return;
  const change = (blocks: Block[]) => writeRegex({ ...regex, variants: [blocks] });

  assert.equal(change([first, editBlock(digits, { count: '+' }), gap, group, last]), 'a\\-b \\d+ (?:x\\-|\\d+ y\\-)z');
  const [number, rest] = group.variants[1];
  assert.equal(number.type, 'run');
  if (number.type !== 'run') return;
  const edited = { ...group, variants: [group.variants[0], [editBlock(number, { set: 'non-space' }), rest]], count: '?' };
  assert.equal(change([first, digits, gap, edited, last]), 'a\\-b \\d\\d (?:x\\-|\\S+ y\\-)?z');
});

test('an unescaped dot between digits is reported and left', () => {
  const found = (regex: string) => looseDots(parsed(regex).variants).length;
  assert.equal(found('10.0.0.1'), 3);
  assert.equal(found('x|(?:10\\.0.1)'), 1);
  for (const regex of ['10\\.0', 'a.b', '1.*2', '\\d.\\d']) assert.equal(found(regex), 0, regex);
});

const dir = process.env['ALLOY_CONFIG_DIR'];
test('the regexes of real files', { skip: !dir && 'ALLOY_CONFIG_DIR is not set' }, () => {
  const files = (readdirSync(dir!, { recursive: true }) as string[])
    .map((name) => join(dir!, name)).filter((path) => path.endsWith('.alloy') && statSync(path).isFile());
  const counts: Record<string, number> = {};
  const reasons: Record<string, number> = {};
  let unread = 0;
  const check = (field: string, value: string, path: string) => {
    counts[field] = (counts[field] ?? 0) + 1;
    // Messages name the place only: the expressions are the user's.
    const place = `${field} ${counts[field]} of ${path}`;
    const regex = parseRegex(value);
    assert.ok(writeRegex(regex) === value, `${place} is not written back unchanged`);
    if ('raw' in regex) {
      const key = `${field}: ${regex.reason}`;
      reasons[key] = (reasons[key] ?? 0) + 1;
    } else {
      const again = parseRegex(rewritten(regex));
      assert.ok(!('raw' in again) && JSON.stringify(bare(again)) === JSON.stringify(bare(regex)), `${place} changes when written anew`);
    }
  };
  for (const path of files) {
    const source = readFileSync(path, 'utf8');
    for (const [, field, literal] of source.matchAll(/^\s*(firstline|expression|regex|skip_regex|selector)\s*=\s*(`[^`]*`|"(?:\\.|[^"\\\n])*")/gm)) {
      const value = stringLiteral(literal);
      if (value === undefined) unread++;
      else if (field !== 'selector') check(field, value, path);
      else {
        for (const condition of parseSelector(value)?.lines ?? []) {
          if (/^[|!]~/.test(condition.source!)) check('line filter', regexOf(condition), path);
        }
      }
    }
  }
  assert.ok(Object.keys(counts).length, 'no regex found');
  console.log(`regexes: ${JSON.stringify(counts)}, raw: ${JSON.stringify(reasons)}, string literals not read: ${unread}`);
});
