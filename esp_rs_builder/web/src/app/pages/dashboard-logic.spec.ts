import { DeviceSummary } from '../api/types';
import {
  boardsOf,
  dashboardStateToParams,
  filterDevices,
  idProblem,
  parseDashboardState,
  pillState,
  skeletonYaml,
  slugify,
  sortDevices,
} from './dashboard-logic';

function dev(id: string, extra: Partial<DeviceSummary> = {}): DeviceSummary {
  return { id, name: id, board: null, board_label: null, last_build: null, modified: 0, error: false, ...extra };
}

const A = dev('kitchen', { name: 'Kitchen light', board: 'xiao-esp32-c6', board_label: 'XIAO ESP32-C6', modified: 30 });
const B = dev('garage', { name: 'garage door', board: 'esp32-s3', board_label: 'ESP32-S3', modified: 10, last_build: { status: 'failed' } });
const C = dev('attic', { name: 'Attic', modified: 20, last_build: { status: 'succeeded' } });
const ALL = [A, B, C];

describe('dashboard logic', () => {
  it('maps the last build to a pill state', () => {
    expect(pillState(A)).toBe('never');
    expect(pillState(B)).toBe('failed');
    expect(pillState(C)).toBe('ok');
    expect(pillState(dev('x', { last_build: { status: 'running' } }))).toBe('building');
    expect(pillState(dev('x', { last_build: { status: 'queued' } }))).toBe('building');
  });

  it('searches name, id and board, case-insensitively', () => {
    const q = (text: string) => filterDevices(ALL, { q: text, states: [], boards: [] }).map((d) => d.id);
    expect(q('KITCHEN')).toEqual(['kitchen']);
    expect(q('door')).toEqual(['garage']);
    expect(q('esp32-c6')).toEqual(['kitchen']);
    expect(q('s3')).toEqual(['garage']);
    expect(q('  ')).toEqual(['kitchen', 'garage', 'attic']);
    expect(q('nothing')).toEqual([]);
  });

  it('ANDs the build state and board filters with the search', () => {
    expect(filterDevices(ALL, { q: '', states: ['failed', 'ok'], boards: [] }).map((d) => d.id)).toEqual(['garage', 'attic']);
    expect(filterDevices(ALL, { q: '', states: [], boards: ['esp32-s3'] }).map((d) => d.id)).toEqual(['garage']);
    expect(filterDevices(ALL, { q: 'a', states: ['ok'], boards: ['esp32-s3'] })).toEqual([]);
  });

  it('sorts by every column in both directions, stably', () => {
    const ids = (k: Parameters<typeof sortDevices>[1], d: 'asc' | 'desc') => sortDevices(ALL, k, d).map((x) => x.id);
    expect(ids('name', 'asc')).toEqual(['attic', 'garage', 'kitchen']);
    expect(ids('name', 'desc')).toEqual(['kitchen', 'garage', 'attic']);
    expect(ids('modified', 'desc')).toEqual(['kitchen', 'attic', 'garage']);
    expect(ids('board', 'asc')).toEqual(['attic', 'garage', 'kitchen']); // no board first
    expect(ids('state', 'asc')).toEqual(['kitchen', 'attic', 'garage']); // never, ok, failed
    expect(ALL.map((d) => d.id)).toEqual(['kitchen', 'garage', 'attic']); // input untouched
  });

  it('lists each board once with its label', () => {
    expect(boardsOf([...ALL, A])).toEqual([
      { id: 'esp32-s3', label: 'ESP32-S3' },
      { id: 'xiao-esp32-c6', label: 'XIAO ESP32-C6' },
    ]);
  });

  it('round-trips the URL state and drops defaults', () => {
    expect(dashboardStateToParams(parseDashboardState({}))).toEqual({
      view: undefined, q: undefined, sort: undefined, dir: undefined, state: undefined, board: undefined,
    });
    const s = parseDashboardState({ view: 'table', q: 'abc', sort: 'name', dir: 'asc', state: 'ok,failed', board: 'esp32-s3' });
    expect(s).toEqual({ view: 'table', q: 'abc', sort: 'name', dir: 'asc', states: ['ok', 'failed'], boards: ['esp32-s3'] });
    expect(dashboardStateToParams(s)).toEqual({ view: 'table', q: 'abc', sort: 'name', dir: 'asc', state: 'ok,failed', board: 'esp32-s3' });
  });

  it('ignores unknown URL values', () => {
    const s = parseDashboardState({ view: 'grid', sort: 'weight', dir: 'up', state: 'ok,bogus' });
    expect(s).toMatchObject({ view: 'cards', sort: 'modified', dir: 'desc', states: ['ok'] });
  });

  it('applies the device id rule of the server', () => {
    expect(idProblem('', [])).toBeTruthy();
    expect(idProblem('Kitchen', [])).toBeTruthy();
    expect(idProblem('-kitchen', [])).toBeTruthy();
    expect(idProblem('a'.repeat(64), [])).toBeTruthy();
    expect(idProblem('a'.repeat(63), [])).toBeNull();
    expect(idProblem('kitchen', ['kitchen'])).toMatch(/already exists/);
    expect(idProblem('kitchen', ['kitchen'], 'kitchen')).toMatch(/current/);
    expect(idProblem('kitchen-2', ['kitchen'], 'kitchen')).toBeNull();
  });

  it('builds a file name from free text and a skeleton YAML', () => {
    expect(slugify('  Kitchen Light #2! ')).toBe('kitchen-light-2');
    expect(slugify('***')).toBe('');
    expect(skeletonYaml('kitchen', 'esp32-s3')).toBe('name: kitchen\nboard: esp32-s3\n');
  });
});
