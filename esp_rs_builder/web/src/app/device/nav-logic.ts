// Pure logic of the device page navigator (task 25a): tiles from the model, diagnostics per tile, form state.
import { Cfg, Comp, Diag, Model, fieldPath, instancePath, matches } from './model';

/** Key of the "Device" tile (name + board). Every other section key is a YAML path such as `wifi` or `sensor[0]`. */
export const DEVICE_SECTION = 'device';

export interface Instance {
  comp: Comp;
  index: number;
  cfg: Cfg;
  path: string;
}

export interface NavTile {
  /** Section key used in the URL (`?section=`): `device` or the instance path. */
  key: string;
  title: string;
  subtitle: string;
  icon: string;
  instance?: Instance;
}

export interface NavGroup {
  kind: string;
  tiles: NavTile[];
}

export interface Nav {
  core: NavTile[];
  groups: NavGroup[];
  componentCount: number;
}

/** Every YAML entry that a known component owns, in component order. */
export function instances(model: Model, components: Comp[]): Instance[] {
  const out: Instance[] = [];
  const seen = new Set<string>();
  for (const comp of components) {
    const sec = model.sections[comp['yaml_key']];
    if (sec === undefined) continue;
    const items: Cfg[] = comp['singleton'] ? [sec] : sec;
    items.forEach((cfg, index) => {
      if (!matches(comp, cfg)) return;
      const path = instancePath(comp, index);
      if (seen.has(path)) return; // two components without a platform on one key: the first owns it
      seen.add(path);
      out.push({ comp, index, cfg, path });
    });
  }
  return out;
}

const KIND_ICONS: Record<string, string> = {
  sensor: 'sensors',
  binary_sensor: 'toggle_on',
  switch: 'toggle_off',
  bus: 'cable',
  network: 'wifi',
  time: 'schedule',
  output: 'output',
};

export function kindIcon(kind: string): string {
  return KIND_ICONS[kind] ?? 'extension';
}

function subtitle(cfg: Cfg): string {
  for (const k of ['name', 'id']) {
    const v = cfg[k];
    if (typeof v === 'string' && v) return v;
  }
  return '';
}

/** Navigator content. Singletons (Wi-Fi, MQTT, ...) are "core"; the rest is grouped by kind, kinds sorted by name. */
export function buildNav(model: Model, components: Comp[], filter = ''): Nav {
  const terms = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (tile: NavTile) => {
    const text = `${tile.title} ${tile.subtitle} ${tile.instance?.comp['kind'] ?? ''}`.toLowerCase();
    return terms.every((x) => text.includes(x));
  };
  const core: NavTile[] = [
    { key: DEVICE_SECTION, title: 'Device', subtitle: model.name || 'name and board', icon: 'developer_board' },
  ];
  const byKind = new Map<string, NavTile[]>();
  let componentCount = 0;
  for (const inst of instances(model, components)) {
    const tile: NavTile = {
      key: inst.path,
      title: inst.comp['title'] || inst.comp['id'],
      subtitle: subtitle(inst.cfg),
      icon: kindIcon(inst.comp['kind'] ?? ''),
      instance: inst,
    };
    if (inst.comp['singleton']) {
      core.push(tile);
    } else {
      componentCount++;
      const kind = inst.comp['kind'] || 'other';
      byKind.set(kind, [...(byKind.get(kind) ?? []), tile]);
    }
  }
  const groups = [...byKind.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([kind, tiles]) => ({ kind, tiles: tiles.filter(hit) }))
    .filter((g) => g.tiles.length);
  return { core: core.filter(hit), groups, componentCount };
}

/** Which accordion holds a section key. */
export function groupOf(key: string, nav: Nav): 'core' | 'components' {
  return nav.core.some((tile) => tile.key === key) ? 'core' : 'components';
}

/** Does a diagnostic path belong to a section (the path equals the key or continues it)? */
export function inSection(diagPath: string, key: string): boolean {
  if (key === DEVICE_SECTION) return diagPath === '' || diagPath === 'name' || diagPath === 'board';
  return diagPath === key || diagPath.startsWith(`${key}.`) || diagPath.startsWith(`${key}[`);
}

export interface Badge {
  errors: number;
  warnings: number;
}

export function badgeFor(diags: Diag[], key: string): Badge {
  const own = diags.filter((d) => inSection(d.path, key));
  return {
    errors: own.filter((d) => d.severity === 'error').length,
    warnings: own.filter((d) => d.severity !== 'error').length,
  };
}

interface FieldLike {
  key: string;
  children?: FieldLike[];
}

/** Every field path of an instance that the validator can name (for `groupDiagnostics`). */
export function knownPaths(model: Model, components: Comp[], fieldsOf: (c: Comp) => FieldLike[]): Set<string> {
  const known = new Set<string>(['board', 'name']);
  const walk = (fields: FieldLike[], prefix: string) => {
    for (const f of fields) {
      const p = fieldPath(prefix, f.key);
      known.add(p);
      if (f.children) walk(f.children, p);
    }
  };
  for (const inst of instances(model, components)) {
    known.add(inst.path);
    known.add(`${inst.path}.platform`);
    walk(fieldsOf(inst.comp), inst.path);
  }
  return known;
}

/** Section to show after a text edit: keep the key when it still exists, otherwise none. */
export function validSection(key: string, nav: Nav): string {
  if (!key) return '';
  const all = [...nav.core, ...nav.groups.flatMap((g) => g.tiles)];
  return all.some((tile) => tile.key === key) ? key : '';
}

/** Remove an instance from the model (singleton: the section; list: the entry, dropping an emptied list). */
export function removeInstance(model: Model, inst: Instance): void {
  const key = inst.comp['yaml_key'];
  if (inst.comp['singleton']) {
    delete model.sections[key];
    return;
  }
  const list: Cfg[] = model.sections[key];
  list.splice(inst.index, 1);
  if (!list.length) delete model.sections[key];
}

/** Append a fresh instance of a component to the model and return its path. */
export function addInstance(model: Model, comp: Comp, fresh: Cfg): string {
  const key = comp['yaml_key'];
  if (comp['singleton']) {
    model.sections[key] = fresh;
    return instancePath(comp, 0);
  }
  const list: Cfg[] = (model.sections[key] ??= []);
  list.push(fresh);
  return instancePath(comp, list.length - 1);
}

/** Every declared id in the model, for `newInstance` (no clashes). */
export function allIds(model: Model, components: Comp[]): Set<string> {
  const ids = new Set<string>();
  for (const inst of instances(model, components)) {
    const id = inst.cfg['id'];
    if (typeof id === 'string') ids.add(id);
  }
  return ids;
}
