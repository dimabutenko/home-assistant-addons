// Pure logic: component schema -> field model, device model -> YAML, diagnostics -> field paths.
// No DOM access here, so everything is unit-testable. Ported from the old `ui/lib/model.js` (task 25a).
/* eslint-disable @typescript-eslint/no-explicit-any */

export type Cfg = Record<string, any>;
export type Comp = Cfg;
export interface Field { key: string; title: string; required: boolean; default?: any; description?: string; kind: string; children?: Field[]; caps?: string[]; target?: string; options?: any[]; min?: number; max?: number; minLength?: number; maxLength?: number; pattern?: string }
export interface Model { board: string; name: string; sections: Record<string, any>; extra: Cfg }
export interface Diag { severity: string; path: string; message: string }

/** Build a flat list of field descriptors from a component `config` JSON Schema. */
export function fieldsFor(config: Cfg, pinRoles: Cfg = {}): Field[] {
  const required = new Set(config['required'] || []);
  const out: Field[] = [];
  for (const [key, p] of Object.entries<any>(config['properties'] || {})) {
    if ('const' in p) continue; // `platform` etc. are fixed by the component, not edited
    const f: Field = {
      kind: '',
      key,
      title: p.title || key,
      required: required.has(key),
      default: p.default,
      description: p.description,
    };
    if (p.type === 'object') {
      Object.assign(f, { kind: 'object', children: fieldsFor(p, {}) });
    } else if (key in pinRoles) {
      Object.assign(f, { kind: 'pin', caps: pinRoles[key].caps || [] });
    } else if (p['x-ref']) {
      Object.assign(f, { kind: 'ref', target: p['x-ref'] });
    } else if (Array.isArray(p.enum)) {
      Object.assign(f, { kind: 'enum', options: p.enum });
    } else if (p.type === 'boolean') {
      f.kind = 'boolean';
    } else if (p.type === 'integer' || p.type === 'number') {
      Object.assign(f, { kind: p.type, min: p.minimum, max: p.maximum });
    } else {
      Object.assign(f, {
        kind: p['x-secret'] ? 'secret' : 'string',
        minLength: p.minLength,
        maxLength: p.maxLength,
        pattern: p.pattern,
      });
    }
    out.push(f);
  }
  return out;
}

/**
 * Does a YAML entry belong to this component? Several components share one YAML key (`sensor:` + `platform: x`),
 * so an entry belongs to the one whose `platform` it names; a component without a platform owns every entry.
 */
export function matches(comp: any, cfg: any) {
  return !comp.platform || cfg?.platform === comp.platform;
}

/** Path of one instance in the YAML (`wifi`, `sensor[0]`), as the validator reports it. */
export function instancePath(comp: any, index: any) {
  return comp.singleton ? comp.yaml_key : `${comp.yaml_key}[${index}]`;
}

/** Path of a field inside an instance, e.g. `sensor[0].temperature.name`. */
export function fieldPath(base: any, ...keys: any[]) {
  return [base, ...keys].join('.');
}

/** Split a diagnostic path into segments: `sensor[0].i2c_id` -> ['sensor', '[0]', 'i2c_id']. */
export function pathSegments(path: any) {
  return path.match(/\[\d+\]|[^.[\]]+/g) || [];
}

function joinSegments(segs: any) {
  return segs.reduce((acc: string, s: string) => (s.startsWith('[') ? acc + s : acc ? `${acc}.${s}` : s), '');
}

/** Resolve a diagnostic path to the deepest known field path (walks up when the exact one is unknown). */
export function resolveDiagPath(path: any, known: any) {
  let segs = pathSegments(path);
  while (segs.length) {
    const candidate = joinSegments(segs);
    if (known.has(candidate)) return candidate;
    segs = segs.slice(0, -1);
  }
  return '';
}

/** Group diagnostics by the field path they belong to (`''` = the config as a whole). */
export function groupDiagnostics(diags: any, known: any) {
  const map = new Map();
  for (const d of diags) {
    const key = resolveDiagPath(d.path, known);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(d);
  }
  return map;
}

/** A fresh instance for a component: only the fixed `platform` plus an id; other values stay unset. */
export function newInstance(comp: any, existingIds: any) {
  const cfg: Cfg = {};
  const props = comp.config['properties'] || {};
  if (props.platform && 'const' in props.platform) cfg['platform'] = props.platform.const;
  if (props.id) {
    let n = 1;
    const base = comp.id.replace(/[^a-z0-9_]/g, '_');
    while (existingIds.has(`${base}${n}`)) n++;
    cfg['id'] = `${base}${n}`;
  }
  return cfg;
}

/** Remove unset values (`undefined`, `''`, `null`). Returns a new value. */
export function clean(value: any): any {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    const out: Cfg = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined || v === '' || v === null) continue;
      out[k] = clean(v);
    }
    return out;
  }
  return value;
}

// ---- `!secret name` values (task 12/13) ----
// `POST /api/parse` returns `!secret name` as `{"$secret": "name"}`; the model keeps that marker and the emitter writes the tag back.

/** Is this value a `!secret` reference marker? */
export function isSecretRef(v: any) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && typeof v.$secret === 'string';
}

/** `{"$secret":"wp"}` -> `!secret wp`. */
export function secretText(ref: any) {
  return `!secret ${ref.$secret}`;
}

/** `!secret wp` (as typed in a form field) -> marker, anything else -> null. */
export function parseSecretText(text: any) {
  const m = /^!secret\s+([A-Za-z0-9_]+)\s*$/.exec(text);
  return m ? { $secret: m[1] } : null;
}

function isObject(v: any) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Parsed config (from `/api/parse`) -> device model `{board, name, sections, extra}`.
 * `extra` keeps every top-level key no component owns (unknown keys are shown in the YAML, never dropped).
 */
export function fromConfig(cfg: any, components: any) {
  const model: Model = { board: '', name: '', sections: {}, extra: {} };
  if (!isObject(cfg)) return model;
  const singleton = new Map();
  for (const comp of components) if (!singleton.has(comp.yaml_key)) singleton.set(comp.yaml_key, comp.singleton);
  for (const [k, raw] of Object.entries(cfg)) {
    // A bare `wifi:` (null) is an empty section of a component that owns the key.
    const v = raw === null && singleton.has(k) ? (singleton.get(k) ? {} : []) : raw;
    if (k === 'board' || k === 'name') {
      if (typeof v === 'string') model[k] = v;
      else model.extra[k] = v;
    } else if (singleton.has(k) && (singleton.get(k) ? isObject(v) : Array.isArray(v) && v.every(isObject))) {
      model.sections[k] = v;
    } else {
      model.extra[k] = v;
    }
  }
  return model;
}

/** Device model `{board, name, sections, extra}` -> plain config object in the YAML layout the server expects. */
export function toConfig(model: any, components: any) {
  const cfg: Cfg = { board: model.board, name: model.name };
  for (const comp of components) {
    const sec = model.sections[comp.yaml_key];
    if (sec === undefined) continue;
    if (comp.singleton) {
      cfg[comp.yaml_key] = clean(sec);
    } else if (sec.length) {
      cfg[comp.yaml_key] = sec.map(clean);
    }
  }
  const out = clean(cfg);
  // Unknown keys are written back untouched (not cleaned); a `name`/`board` that is not a string
  // (`name: !secret dev`) is kept while the form field is empty.
  for (const [k, v] of Object.entries(model.extra || {})) if (!(k in out)) out[k] = v;
  return out;
}

/** Replace every `x-secret` value of an instance with `***` (for the on-screen preview). */
export function maskSecrets(cfg: any, schema: any) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  const out: Cfg = {};
  for (const [k, v] of Object.entries(cfg)) {
    const p = schema?.properties?.[k];
    if (p?.['x-secret'] && typeof v === 'string') out[k] = '***';
    else if (p?.type === 'object') out[k] = maskSecrets(v, p);
    else out[k] = v;
  }
  return out;
}

/** Same as `toConfig`, with secrets masked; singleton and list sections use the right schema. */
export function toMaskedConfig(model: any, components: any) {
  const cfg = toConfig(model, components);
  for (const comp of components) {
    const sec = cfg[comp.yaml_key];
    if (sec === undefined) continue;
    cfg[comp.yaml_key] = comp.singleton
      ? maskSecrets(sec, comp.config)
      : sec.map((i: any) => maskSecrets(i, comp.config));
  }
  return cfg;
}

// ---- YAML emitter (block style, enough for the config layout) ----

const PLAIN = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
const RESERVED = /^(true|false|yes|no|on|off|null|y|n)$/i;

function scalar(v: any) {
  if (typeof v === 'string') return PLAIN.test(v) && !RESERVED.test(v) ? v : JSON.stringify(v);
  return String(v);
}

/** A key, quoted when it is not a plain word (`"a: b"`, `"#c"`, `"1"`). */
function key(k: any) {
  return PLAIN.test(k) && !RESERVED.test(k) ? k : JSON.stringify(k);
}

/** Flow style (`[1, [2]]`, `{a: 1}`), used for values inside lists that the block layout cannot hold. */
function flow(v: any): string {
  if (isSecretRef(v)) return secretText(v);
  if (Array.isArray(v)) return `[${v.map(flow).join(', ')}]`;
  if (isObject(v)) return `{${Object.entries(v).map(([k, x]) => `${key(k)}: ${flow(x)}`).join(', ')}}`;
  return scalar(v);
}

function inline(v: any) {
  return isSecretRef(v) ? secretText(v) : scalar(v);
}

export function toYaml(value: any, indent: number = 0): string {
  const pad = ' '.repeat(indent);
  const lines: string[] = [];
  for (const [name, v] of Object.entries(value)) {
    const k = key(name);
    if (Array.isArray(v)) {
      if (!v.length) {
        lines.push(`${pad}${k}: []`);
        continue;
      }
      lines.push(`${pad}${k}:`);
      for (const item of v) {
        if (Array.isArray(item)) {
          lines.push(`${pad}  - ${flow(item)}`);
          continue;
        }
        if (!isObject(item) || isSecretRef(item)) {
          lines.push(`${pad}  - ${inline(item)}`);
          continue;
        }
        if (!Object.keys(item).length) {
          lines.push(`${pad}  - {}`);
          continue;
        }
        const sub = toYaml(item, indent + 4).split('\n');
        sub[0] = `${pad}  - ${sub[0].trimStart()}`;
        lines.push(...sub);
      }
    } else if (isSecretRef(v)) {
      lines.push(`${pad}${k}: ${secretText(v)}`);
    } else if (v && typeof v === 'object') {
      // An empty top-level section is a bare `key:` (what a person types next; `fromConfig` reads it back as `{}`);
      // deeper empty mappings are written `{}` so they stay mappings (an optional object that is ticked on).
      if (Object.keys(v).length) lines.push(`${pad}${k}:`, toYaml(v, indent + 2));
      else lines.push(indent === 0 ? `${pad}${k}:` : `${pad}${k}: {}`);
    } else {
      lines.push(`${pad}${k}: ${scalar(v)}`);
    }
  }
  return lines.join('\n');
}

/** GPIO numbers used by the config: every component pin role whose value is set. gpio -> field path. */
export function usedPins(model: any, components: any) {
  const used = new Map();
  for (const comp of components) {
    const sec = model.sections[comp.yaml_key];
    if (sec === undefined) continue;
    const items = comp.singleton ? [sec] : sec;
    items.forEach((cfg: any, i: number) => {
      if (!matches(comp, cfg)) return;
      for (const role of Object.keys(comp.pins || {})) {
        const g = cfg[role];
        if (Number.isInteger(g)) used.set(g, fieldPath(instancePath(comp, i), role));
      }
    });
  }
  return used;
}

/** Declared ids of instances of a component (for `x-ref` selects). */
export function idsOf(model: any, components: any, compId: any) {
  const ids = [];
  for (const comp of components.filter((c: any) => c.id === compId)) {
    const sec = model.sections[comp.yaml_key];
    if (!sec) continue;
    for (const cfg of comp.singleton ? [sec] : sec) if (cfg.id && matches(comp, cfg)) ids.push(cfg.id);
  }
  return ids;
}

// ---- component catalog and coverage (task 11) ----

/** A stub = an ESPHome component whose option names are imported but whose firmware module does not exist yet. */
export function isStub(comp: any) {
  return comp.status === 'stub';
}

/**
 * Entries of the "add component" list: every component, ported ones first within a kind.
 * `query` is split on spaces; each term must occur in the id, title, kind, YAML key or platform (case-insensitive).
 * `added(comp)` marks a singleton that is already in the config (it cannot be added twice).
 */
export function catalog(components: any, query: string = '', added: any = () => false) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const entries = [];
  for (const comp of components) {
    const text = [comp.id, comp.title, comp.kind, comp.yaml_key, comp.platform].filter(Boolean).join(' ').toLowerCase();
    if (!terms.every((t) => text.includes(t))) continue;
    entries.push({
      id: comp.id,
      title: comp.title || comp.id,
      kind: comp.kind || 'other',
      stub: isStub(comp),
      added: !isStub(comp) && added(comp),
    });
  }
  const order = (e: any) => (e.stub ? 1 : 0);
  return entries.sort((a: any, b: any) => a.kind.localeCompare(b.kind) || order(a) - order(b) || a.title.localeCompare(b.title));
}

/** Ready vs. stub counts overall and per kind (category), kinds sorted by name. */
export function coverage(components: any) {
  const kinds = new Map();
  let ready = 0;
  let stub = 0;
  for (const comp of components) {
    const kind = comp.kind || 'other';
    const row = kinds.get(kind) ?? { kind, ready: 0, stub: 0, total: 0 };
    if (isStub(comp)) {
      row.stub++;
      stub++;
    } else {
      row.ready++;
      ready++;
    }
    row.total++;
    kinds.set(kind, row);
  }
  return { ready, stub, total: ready + stub, kinds: [...kinds.values()].sort((a, b) => a.kind.localeCompare(b.kind)) };
}
