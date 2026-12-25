import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentData, StageData } from './api.ts';
import { locate, openChain, rawStringLines } from './chain.ts';
import type { Item, Result } from './chain.ts';
import { dropTarget, layoutChain } from './layout.ts';
import { STAGE_CHAIN, createStage } from './stage.ts';
import { templateCode } from './templates.ts';

/** The component as the backend would send it: stages from brace matching, byte offsets. */
function parse(source: string): ComponentData {
  const bytes = (to: number) => Buffer.byteLength(source.slice(0, to));
  const code = source.replace(/"(\\.|[^"\\\n])*"|`[^`]*`|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, '_'));
  const end = (from: number) => {
    let depth = 0;
    for (let i = code.indexOf('{', from); ; i++) {
      if (code[i] === '{') depth++;
      else if (code[i] === '}' && !--depth) return i + 1;
    }
  };
  const read = (from: number, to: number): StageData[] => {
    const out: StageData[] = [];
    const pattern = /stage\.(\w+)/g;
    pattern.lastIndex = from;
    for (let m = pattern.exec(code); m && m.index < to; m = pattern.exec(code)) {
      const stop = end(m.index);
      let commentStart = source.lastIndexOf('\n', m.index) + 1;
      while (commentStart > 0) {
        const above = source.lastIndexOf('\n', commentStart - 2) + 1;
        if (!source.slice(above, commentStart).trim().startsWith('//')) break;
        commentStart = above;
      }
      out.push({
        type: m[1], comment: '', commentStart: bytes(commentStart), line: 1, start: bytes(m.index), end: bytes(stop),
        raw: source.slice(m.index, stop), args: [], stages: read(code.indexOf('{', m.index) + 1, stop),
      });
      pattern.lastIndex = stop;
    }
    return out;
  };
  const start = source.indexOf('loki.process');
  const stop = end(start);
  return {
    id: 'loki.process.p', name: 'loki.process', label: 'p', comment: '', commentStart: 0, line: 1, start: bytes(start),
    end: bytes(stop), raw: source.slice(start, stop), args: [], refs: [], rules: [], stages: read(code.indexOf('{', start) + 1, stop),
  };
}

function open(source: string) {
  const chain = openChain(source, parse(source), STAGE_CHAIN);
  const stageData = (tree: Item[]) => chain.blocks(tree) as StageData[];
  /** The key of the stage whose text contains `text`, the innermost one. */
  const key = (text: string, tree: Item[] = chain.tree): number => {
    for (const item of tree) {
      const raw = item.data?.raw ?? item.added!.code;
      if (!raw.includes(text)) continue;
      return item.children.some((c) => (c.data?.raw ?? c.added!.code).includes(text)) ? key(text, item.children) : item.key;
    }
    throw new Error(text);
  };
  return { chain, key, stageData };
}

function tree(result: Result): Item[] {
  assert.ok('tree' in result, 'reason' in result ? result.reason : '');
  return result.tree;
}
const reason = (result: Result) => ('reason' in result ? result.reason : '');

const FILE = `// ключ
loki.process "p" {
  forward_to = []

  // one
  stage.one {
    a = "я"
  }

  // free

  // two
  stage.two {} // behind

  stage.match {
    selector = "{}"

    stage.three {}

    stage.four {}
  }
}

other "o" {}
`;
const ONE = '  // one\n  stage.one {\n    a = "я"\n  }\n';

test('chain: move there and back gives identical bytes', () => {
  for (const eol of ['\n', '\r\n']) {
    const source = FILE.replaceAll('\n', eol);
    const { chain, key } = open(source);
    const one = key('stage.one');
    const match = key('stage.match');
    assert.equal(chain.build(chain.tree), source);
    for (const place of [{ parent: null, index: 2, side: 'after' }, { parent: match, index: 1, side: 'before' }] as const) {
      const moved = tree(chain.move(chain.tree, one, place));
      assert.notEqual(chain.build(moved), source);
      assert.equal(chain.build(tree(chain.move(moved, one, { parent: null, index: 0, side: 'before' }))), source);
    }
  }
});

test('chain: a comment travels with its stage, free comments and arguments stay', () => {
  for (const eol of ['\n', '\r\n']) {
    const source = FILE.replaceAll('\n', eol);
    const { chain, key } = open(source);
    const moved = tree(chain.move(chain.tree, key('stage.one'), { parent: null, index: 1, side: 'after' }));
    const expected = FILE.replace(`${ONE}\n`, '').replace('// behind\n', `// behind\n\n${ONE}`);
    assert.equal(chain.build(moved), expected.replaceAll('\n', eol));
  }
});

test('chain: delete takes one blank line with it', () => {
  const { chain, key } = open(FILE);
  const without = (text: string) => chain.build(tree(chain.remove(chain.tree, key(text))));
  assert.equal(without('stage.one'), FILE.replace(`${ONE}\n`, ''));
  assert.equal(without('stage.three'), FILE.replace('    stage.three {}\n\n', ''));
  assert.equal(without('stage.four'), FILE.replace('\n    stage.four {}\n', ''));
  const both = tree(chain.remove(tree(chain.remove(chain.tree, key('stage.three'))), key('stage.four')));
  assert.equal(chain.build(both), FILE.replace('\n\n    stage.three {}\n\n    stage.four {}', ''));
});

test('chain: add before, after and into an empty chain', () => {
  const fields = { comment: 'why', code: 'stage.x {\n\ta = 1\n}' };
  const added = '// why\n  stage.x {\n  \ta = 1\n  }\n';
  const { chain, key } = open(FILE);
  const at = (index: number, side: 'before' | 'after') => chain.build(tree(chain.add(chain.tree, { parent: null, index, side }, fields)));
  assert.equal(at(0, 'before'), FILE.replace(ONE, `  ${added}\n${ONE}`));
  assert.equal(at(1, 'after'), FILE.replace(ONE, `${ONE}\n  ${added}`));
  assert.equal(at(1, 'before'), FILE.replace('  // two\n', `  ${added}\n  // two\n`));
  assert.equal(at(3, 'after'), FILE.replace('    stage.four {}\n  }\n', `    stage.four {}\n  }\n\n  ${added}`));

  const empty = 'loki.process "p" {\n\tstage.match {\n\t\tselector = "{}"\n\t}\n}\n';
  const inner = open(empty);
  const inside = inner.chain.add(inner.chain.tree, { parent: inner.key('stage.match'), index: 0, side: 'after' },
    { comment: '', code: 'stage.cri {}' });
  assert.equal(inner.chain.build(tree(inside)), empty.replace('"{}"\n', '"{}"\n\t\tstage.cri {}\n'));
  const bare = open('loki.process "p" {\n}\n');
  const first = bare.chain.add(bare.chain.tree, { parent: null, index: 0, side: 'after' }, { comment: '', code: 'stage.cri {}' });
  assert.equal(bare.chain.build(tree(first)), 'loki.process "p" {\n\tstage.cri {}\n}\n');
});

test('chain: into and out of stage.match, several operations, undo', () => {
  for (const eol of ['\n', '\r\n']) {
    const source = FILE.replaceAll('\n', eol);
    const { chain, key } = open(source);
    const match = key('stage.match');
    const first = tree(chain.move(chain.tree, key('stage.one'), { parent: match, index: 1, side: 'after' }));
    const inside = FILE.replace(`${ONE}\n`, '')
      .replace('    stage.three {}\n', '    stage.three {}\n\n    // one\n    stage.one {\n      a = "я"\n    }\n');
    assert.equal(chain.build(first), inside.replaceAll('\n', eol));
    const second = tree(chain.move(first, key('stage.four'), { parent: null, index: 0, side: 'before' }));
    const third = tree(chain.remove(second, key('stage.two')));
    // `four` was put in front of `two`: with `two` gone it takes its place, below the free comment.
    assert.equal(chain.build(third), inside.replace('\n    stage.four {}\n', '')
      .replace('  // two\n  stage.two {} // behind\n', '  stage.four {}\n').replaceAll('\n', eol));
    // Undo is the previous tree.
    assert.equal(chain.build(first), inside.replaceAll('\n', eol));
    assert.equal(chain.build(chain.tree), source);
  }
});

test('chain: a multi-line string keeps its content and stays on its level', () => {
  const source = 'loki.process "p" {\n  stage.a {\n    t = `x\ny`\n  }\n  stage.b {}\n  stage.match {\n    stage.c {}\n  }\n}\n';
  const { chain, key } = open(source);
  const moved = tree(chain.move(chain.tree, key('stage.a'), { parent: null, index: 1, side: 'after' }));
  assert.equal(chain.build(moved),
    'loki.process "p" {\n  stage.b {}\n  stage.a {\n    t = `x\ny`\n  }\n  stage.match {\n    stage.c {}\n  }\n}\n');
  const place = { parent: key('stage.match'), index: 0, side: 'before' } as const;
  assert.match(reason(chain.move(chain.tree, key('stage.a'), place)), /multi-line/);
  const added = chain.add(chain.tree, place, { comment: '', code: 'stage.d {\n  t = `p\nq`\n}' });
  assert.ok(chain.build(tree(added)).includes('    stage.d {\n      t = `p\nq`\n    }\n'));
  assert.deepEqual([...rawStringLines('a = "`"\n// `\n/* ` */\nb = `\n"\n`\nc')], [4, 5]);
});

test('chain: refused operations', () => {
  const source = 'loki.process "p" {\n  stage.a {} stage.b {}\n  stage.c {}\n  stage.match { }\n}\n';
  const { chain, key } = open(source);
  const match = key('stage.match');
  const fields = { comment: '', code: 'stage.x {}' };
  assert.match(reason(chain.remove(chain.tree, key('stage.a'))), /shares a line/);
  assert.match(reason(chain.move(chain.tree, key('stage.b'), { parent: null, index: 3, side: 'after' })), /shares a line/);
  assert.match(reason(chain.add(chain.tree, { parent: null, index: 2, side: 'after' }, fields)), /shares a line/);
  assert.match(reason(chain.add(chain.tree, { parent: match, index: 0, side: 'after' }, fields)), /closing brace/);
  assert.match(reason(chain.move(chain.tree, match, { parent: match, index: 0, side: 'after' })), /itself/);
  // Next to a whole stage it works, and the shared line stays as it is.
  assert.equal(chain.build(tree(chain.add(chain.tree, { parent: null, index: 2, side: 'before' }, fields))),
    source.replace('  stage.c', '  stage.x {}\n  stage.c'));
  const added = chain.add(chain.tree, { parent: null, index: 4, side: 'after' }, { comment: '', code: 'stage.match {}' });
  assert.ok('tree' in added);
  assert.match(reason(chain.add(added.tree, { parent: added.key, index: 0, side: 'after' }, fields)), /Save the new/);
});

test('chain: the text of an added stage and what the graph shows', () => {
  const { chain, stageData } = open(FILE);
  const added = chain.add(chain.tree, { parent: null, index: 0, side: 'before' }, { comment: '', code: 'stage.x {}' });
  assert.ok('tree' in added);
  const edited = tree(chain.edit(added.tree, added.key, { comment: '', code: 'stage.y {}' }));
  assert.ok(chain.build(edited).includes('  stage.y {}\n'));
  assert.equal(stageData(edited)[0].type, 'y');
  assert.equal(locate(tree(chain.remove(edited, added.key)), added.key), undefined);
});

test('drop target: between stages, into a match, nowhere', () => {
  const { chain, key, stageData } = open(FILE);
  const { boxes } = layoutChain(stageData(chain.tree).map(createStage));
  const [one, two, match, three] = boxes;
  const drop = (x: number, y: number) => dropTarget(boxes, `s${key('stage.one')}`, { x, y });
  assert.deepEqual([drop(10, two.y + 1)?.index, drop(10, two.y + 1)?.side], [0, 'before']);
  assert.deepEqual([drop(10, two.y + two.height - 1)?.index, drop(10, two.y + two.height - 1)?.side], [1, 'after']);
  const inside = drop(three.x + 30, match.y + three.y + 1);
  assert.deepEqual([inside?.parentId, inside?.index, inside?.side], [match.id, 0, 'before']);
  assert.equal(drop(-50, one.y), undefined);
  assert.equal(drop(10, match.y + match.height + 500), undefined);
});

test('templates use the indent step of the file', () => {
  assert.equal(open(FILE).chain.unit, '  ');
  assert.equal(templateCode('labels', '  '), 'stage.labels {\n  values = { name = "" }\n}');
});
