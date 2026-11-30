import { LineSplitter, appendCapped, levelOf, passes, stamp, stripAnsi, toText } from './log-logic';

const G = '\u001b[32m';
const R = '\u001b[0m';

describe('log-logic', () => {
  it('reads the level of an esp-println line, with or without colours', () => {
    expect(levelOf(`${G}INFO - boot: x${R}`)).toBe('info');
    expect(levelOf('ERROR - boom')).toBe('error');
    expect(levelOf('ESP-ROM:esp32c6-20220919')).toBeNull();
    expect(levelOf('INFOX - no')).toBeNull();
  });

  it('filters by level and text', () => {
    expect(passes('DEBUG - a', 'info', '')).toBe(false);
    expect(passes('WARN - a', 'info', '')).toBe(true);
    expect(passes('ERROR - a', 'error', '')).toBe(true);
    expect(passes('INFO - a', 'error', '')).toBe(false);
    expect(passes('rom banner', 'error', '')).toBe(true); // no level: kept
    expect(passes(`${G}INFO - Wifi connected${R}`, 'all', 'wifi')).toBe(true);
    expect(passes('INFO - mqtt', 'all', 'wifi')).toBe(false);
  });

  it('splits chunks into lines and keeps the partial one', () => {
    const s = new LineSplitter();
    expect(s.push('a\r\nb')).toEqual(['a']);
    expect(s.push('c\n\nd')).toEqual(['bc', '']);
    expect(s.flush()).toBe('d');
    expect(s.flush()).toBe('');
  });

  it('cuts an over-long line', () => {
    const s = new LineSplitter();
    const out = s.push('x'.repeat(5000));
    expect(out).toHaveLength(1);
    expect(out[0]).toHaveLength(2000);
    expect(s.flush()).toBe('');
  });

  it('caps the list and reports dropped lines', () => {
    const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ t: i, text: String(i) }));
    const r = appendCapped(mk(3), mk(2), 4);
    expect(r.dropped).toBe(1);
    expect(r.lines).toHaveLength(4);
    expect(appendCapped([], mk(1), 4).dropped).toBe(0);
  });

  it('formats the time and the download text without colours', () => {
    expect(stamp(new Date(2024, 0, 1, 3, 4, 5, 6).getTime())).toBe('03:04:05.006');
    const t = new Date(2024, 0, 1, 0, 0, 1, 2).getTime();
    expect(toText([{ t, text: `${G}INFO - hi${R}` }])).toBe('[00:00:01.002] INFO - hi\n');
    expect(toText([])).toBe('');
    expect(stripAnsi(`${G}x${R}`)).toBe('x');
  });
});
