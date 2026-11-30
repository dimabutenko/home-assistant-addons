// Pure parts of the devices dashboard: build-state mapping, filtering, sorting, URL state, device-id rules.
import { DeviceSummary } from '../api/types';
import { PillState } from '../shared/status-pill';

export type View = 'cards' | 'table';
export type SortKey = 'name' | 'board' | 'state' | 'modified';
export type SortDir = 'asc' | 'desc';

export interface DashboardState {
  view: View;
  q: string;
  sort: SortKey;
  dir: SortDir;
  /** Build states to show; empty = all. */
  states: PillState[];
  /** Board ids to show; empty = all. */
  boards: string[];
}

export const DEFAULT_DASHBOARD_STATE: DashboardState = {
  view: 'cards',
  q: '',
  sort: 'modified',
  dir: 'desc',
  states: [],
  boards: [],
};

export const PILL_STATES: readonly PillState[] = ['never', 'building', 'ok', 'failed'];
const SORT_KEYS: readonly SortKey[] = ['name', 'board', 'state', 'modified'];

type Params = Record<string, string | undefined>;

/** Build state shown in the pill; a device that was never built (or whose history is unknown) is `never`. */
export function pillState(d: DeviceSummary): PillState {
  switch (d.last_build?.status) {
    case 'queued':
    case 'running':
      return 'building';
    case 'succeeded':
      return 'ok';
    case 'failed':
      return 'failed';
    default:
      return 'never';
  }
}

export function parseDashboardState(params: Params): DashboardState {
  const list = (v: string | undefined) => (v ? v.split(',').filter(Boolean) : []);
  return {
    view: params['view'] === 'table' ? 'table' : 'cards',
    q: params['q'] ?? '',
    sort: SORT_KEYS.find((k) => k === params['sort']) ?? DEFAULT_DASHBOARD_STATE.sort,
    dir: params['dir'] === 'asc' ? 'asc' : params['dir'] === 'desc' ? 'desc' : DEFAULT_DASHBOARD_STATE.dir,
    states: list(params['state']).filter((s): s is PillState => PILL_STATES.includes(s as PillState)),
    boards: list(params['board']),
  };
}

/** Query params for the router; defaults are left out to keep the hash short. */
export function dashboardStateToParams(s: DashboardState): Params {
  const d = DEFAULT_DASHBOARD_STATE;
  return {
    view: s.view === d.view ? undefined : s.view,
    q: s.q || undefined,
    sort: s.sort === d.sort ? undefined : s.sort,
    dir: s.dir === d.dir ? undefined : s.dir,
    state: s.states.length ? s.states.join(',') : undefined,
    board: s.boards.length ? s.boards.join(',') : undefined,
  };
}

/** Search matches name, id and board (id or label), case-insensitive; filters are ANDed. */
export function filterDevices(devices: DeviceSummary[], s: Pick<DashboardState, 'q' | 'states' | 'boards'>): DeviceSummary[] {
  const q = s.q.trim().toLowerCase();
  return devices.filter((d) => {
    if (s.states.length && !s.states.includes(pillState(d))) return false;
    if (s.boards.length && !(d.board && s.boards.includes(d.board))) return false;
    if (!q) return true;
    return [d.name, d.id, d.board ?? '', d.board_label ?? ''].some((t) => t.toLowerCase().includes(q));
  });
}

export function sortDevices(devices: DeviceSummary[], key: SortKey, dir: SortDir): DeviceSummary[] {
  const sign = dir === 'asc' ? 1 : -1;
  const text = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  const cmp = (a: DeviceSummary, b: DeviceSummary): number => {
    switch (key) {
      case 'name':
        return text(a.name, b.name);
      case 'board':
        return text(a.board_label ?? a.board ?? '', b.board_label ?? b.board ?? '');
      case 'state':
        return PILL_STATES.indexOf(pillState(a)) - PILL_STATES.indexOf(pillState(b));
      case 'modified':
        return a.modified - b.modified;
    }
  };
  // Ties fall back to the name so the order is stable between refreshes.
  return [...devices].sort((a, b) => sign * cmp(a, b) || text(a.name, b.name) || text(a.id, b.id));
}

/** Distinct boards of the stored devices, for the filter menu. */
export function boardsOf(devices: DeviceSummary[]): { id: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const d of devices) if (d.board && !seen.has(d.board)) seen.set(d.board, d.board_label ?? d.board);
  return [...seen].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));
}

/** Same rule as the server (`valid_id`): 1-63 chars of `a-z 0-9 -`, not starting with `-`. */
export const DEVICE_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** A file name suggestion for a free-text device name. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '');
}

/** Live check of a target id; `null` = fine. `own` is the id being renamed (keeping it is not a clash). */
export function idProblem(id: string, existing: readonly string[], own?: string): string | null {
  if (!id) return 'Enter a name';
  if (!DEVICE_ID.test(id)) return "Use 1-63 characters: a-z, 0-9 and '-', not starting with '-'";
  if (id === own) return 'This is the current name';
  if (existing.includes(id)) return 'A device with this name already exists';
  return null;
}

/** Skeleton YAML of a new device (until the wizard of task 24). */
export function skeletonYaml(name: string, board: string): string {
  return `name: ${name}\nboard: ${board}\n`;
}
