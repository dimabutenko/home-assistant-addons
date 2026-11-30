import { BuildRecord } from '../api/types';
import { parseAnsi } from './ansi';
import { formatDuration, formatSize, isFinal, latestFirmware, noImageReason, serialSupported } from './build-logic';

function rec(id: string, status: BuildRecord['status'], has_firmware: boolean): BuildRecord {
  return { id, device: 'd', status, started: 1, finished: 2, duration_s: 1, firmware_size: 10, board: 'b', version: '0', has_firmware };
}

describe('parseAnsi', () => {
  it('keeps plain text as one segment', () => {
    expect(parseAnsi('hello')).toEqual([{ text: 'hello', cls: '' }]);
  });

  it('turns colour codes into classes and resets them', () => {
    expect(parseAnsi('a\u001b[31mred\u001b[0mb')).toEqual([
      { text: 'a', cls: '' },
      { text: 'red', cls: 'ansi-red' },
      { text: 'b', cls: '' },
    ]);
  });

  it('handles bold, bright colours and a bare reset', () => {
    expect(parseAnsi('\u001b[1;92mok\u001b[m')).toEqual([{ text: 'ok', cls: 'ansi-bright-green ansi-bold' }]);
  });

  it('drops non-colour escapes and stray ESC bytes', () => {
    expect(parseAnsi('x\u001b[2Ky\u001b')).toEqual([{ text: 'xy', cls: '' }]);
  });

  it('never produces markup: tags stay text', () => {
    expect(parseAnsi('<b>x</b>')).toEqual([{ text: '<b>x</b>', cls: '' }]);
  });

  it('returns nothing for an empty line', () => {
    expect(parseAnsi('')).toEqual([]);
  });
});

describe('build-logic', () => {
  it('formats durations', () => {
    expect(formatDuration(4)).toBe('4 s');
    expect(formatDuration(65)).toBe('1 min 5 s');
    expect(formatDuration(null)).toBe('-');
  });

  it('formats sizes', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2.0 KiB');
    expect(formatSize(3 * 1024 * 1024)).toBe('3.0 MiB');
    expect(formatSize(undefined)).toBe('-');
  });

  it('knows final statuses', () => {
    expect(isFinal('succeeded')).toBe(true);
    expect(isFinal('failed')).toBe(true);
    expect(isFinal('running')).toBe(false);
    expect(isFinal('queued')).toBe(false);
  });

  it('picks the newest build whose image still exists', () => {
    const list = [rec('4', 'failed', false), rec('3', 'succeeded', false), rec('2', 'succeeded', true), rec('1', 'succeeded', true)];
    expect(latestFirmware(list)?.id).toBe('2');
    expect(latestFirmware([rec('1', 'failed', false)])).toBeNull();
  });

  it('explains a missing image', () => {
    expect(noImageReason(rec('1', 'failed', false))).toContain('did not succeed');
    expect(noImageReason(rec('1', 'succeeded', false))).toContain('removed');
    expect(noImageReason(rec('1', 'succeeded', true))).toBe('');
  });

  it('detects Web Serial', () => {
    expect(serialSupported({ serial: {} })).toBe(true);
    expect(serialSupported({})).toBe(false);
    expect(serialSupported(undefined)).toBe(false);
  });
});
