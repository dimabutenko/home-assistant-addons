import { describe, expect, it } from 'vitest';
import { BoardSchema } from '../api/types';
import { buildPinout } from './pinout-logic';

const board: BoardSchema = {
  id: 'b',
  label: 'B',
  pins: [
    { gpio: 0, label: 'D0', ui: { side: 'left', x: 0, y: 20 } },
    { gpio: 4, label: 'P4', flags: ['pad'], ui: { side: 'left', x: 0, y: 40 } },
    { gpio: 15, flags: ['onboard'] },
  ],
  fixed: [
    { id: '5v', label: '5V', kind: 'power', note: 'USB 5 V', ui: { side: 'right', x: 100, y: 20 } },
    { id: 'gnd', label: 'GND', kind: 'ground', ui: { side: 'right', x: 100, y: 40 } },
  ],
};

describe('buildPinout', () => {
  it('draws GPIO pins, pads and fixed pins; skips pins without ui', () => {
    const m = buildPinout(board)!;
    expect(m.items.map((i) => [i.label, i.kind, i.side])).toEqual([
      ['D0', 'gpio', 'left'],
      ['5V', 'power', 'right'],
      ['P4', 'pad', 'left'],
      ['GND', 'ground', 'right'],
    ]);
    expect(m.items.find((i) => i.label === 'D0')!.sub).toBe('GPIO0');
    expect(m.items.find((i) => i.label === '5V')!.sub).toBe('');
    expect(m.items.find((i) => i.label === '5V')!.hint).toContain('USB 5 V');
  });

  it('puts left pins on the left edge and right pins on the right edge', () => {
    const m = buildPinout(board)!;
    const left = m.items.find((i) => i.label === 'D0')!;
    const right = m.items.find((i) => i.label === '5V')!;
    expect(left.cx).toBe(m.body.x);
    expect(right.cx).toBe(m.body.x + m.body.w);
    expect(m.height).toBeGreaterThan(Math.max(left.cy, right.cy));
  });

  it('lists only the drawn kinds in the legend', () => {
    expect(buildPinout(board)!.legend).toEqual(['gpio', 'pad', 'power', 'ground']);
    const noFixed = { ...board, fixed: undefined, pins: [board.pins![0]] };
    expect(buildPinout(noFixed)!.legend).toEqual(['gpio']);
  });

  it('returns null for chip-level boards and missing boards', () => {
    expect(buildPinout(null)).toBeNull();
    expect(buildPinout({ id: 'c', label: 'c', pins: [{ gpio: 1 }] })).toBeNull();
  });

  it('treats an unknown kind as a plain fixed pin', () => {
    const m = buildPinout({ id: 'x', label: 'x', fixed: [{ id: 'a', label: 'A', kind: 'weird', ui: { side: 'left', y: 0 } }] })!;
    expect(m.items[0].kind).toBe('other');
  });
});
