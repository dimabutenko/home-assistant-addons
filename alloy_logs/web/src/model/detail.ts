// What the running Alloy says about a component (GET api/v0/web/components/<id>): its health and, as name and value
// tables, the arguments in effect, the exports and the debug info. The values arrive as typed JSON (Alloy's
// syntax/encoding/alloyjson); they are written here as Alloy text, secrets as Alloy masks them: (secret).

export type Value =
  | { type: 'null' }
  | { type: 'number'; value: number }
  | { type: 'bool'; value: boolean }
  | { type: 'string' | 'function' | 'capsule'; value: string }
  | { type: 'array'; value: Value[] }
  | { type: 'object'; value: { key: string; value: Value }[] };

export type Statement =
  | { type: 'attr'; name: string; value: Value }
  | { type: 'block'; name: string; label?: string; body: Statement[] | null };

/** The answer of Alloy, the parts that are shown. */
export interface Answer {
  health: { state: string; message?: string; updatedTime?: string };
  /** The kind of the component has a live debugging stream; whether the service is on, only the stream says. */
  liveDebuggingEnabled?: boolean;
  arguments?: Statement[] | null;
  exports?: Statement[] | null;
  debugInfo?: Statement[] | null;
}

/** The attributes of the body or of one block in it; `block` is its path, "" for the body. */
export interface Table {
  block: string;
  rows: { name: string; value: string }[];
}

export interface Section {
  title: string;
  tables: Table[];
}

const IDENTIFIER = /^[A-Za-z_]\w*$/;

export function text(value: Value, indent = ''): string {
  switch (value.type) {
    case 'null':
      return 'null';
    case 'string':
      return JSON.stringify(value.value);
    case 'array': {
      const items = value.value.map((v) => text(v, `${indent}  `));
      // A list of objects (targets) reads better with one item per line.
      if (!value.value.some((v) => v.type === 'object')) return `[${items.join(', ')}]`;
      return `[\n${items.map((i) => `${indent}  ${i},\n`).join('')}${indent}]`;
    }
    case 'object': {
      if (!value.value.length) return '{}';
      const fields = value.value.map(({ key, value: v }) =>
        `${indent}  ${IDENTIFIER.test(key) ? key : JSON.stringify(key)} = ${text(v, `${indent}  `)},\n`);
      return `{\n${fields.join('')}${indent}}`;
    }
    default:
      return String(value.value);
  }
}

/** The body first, then its blocks, depth first; blocks of the same name are numbered. */
function tables(body: Statement[], path: string): Table[] {
  const rows: Table['rows'] = [];
  const inner: Table[] = [];
  const names = body.flatMap((s) => (s.type === 'block' ? [s.label ? `${s.name} "${s.label}"` : s.name] : []));
  const seen = new Map<string, number>();
  let block = 0;
  for (const statement of body) {
    if (statement.type === 'attr') {
      rows.push({ name: statement.name, value: text(statement.value) });
      continue;
    }
    const name = names[block++];
    const number = (seen.get(name) ?? 0) + 1;
    seen.set(name, number);
    const title = names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} #${number}`;
    const nested = path ? `${path} / ${title}` : title;
    const found = tables(statement.body ?? [], nested);
    // A block without anything set still counts.
    inner.push(...(found.length ? found : [{ block: nested, rows: [] }]));
  }
  return rows.length ? [{ block: path, rows }, ...inner] : inner;
}

/** The parts that have something to show. */
export function sections(answer: Answer): Section[] {
  return [
    { title: 'Arguments in effect', body: answer.arguments },
    { title: 'Exports', body: answer.exports },
    { title: 'Debug info', body: answer.debugInfo },
  ].flatMap(({ title, body }) => (body?.length ? [{ title, tables: tables(body, '') }] : []));
}
