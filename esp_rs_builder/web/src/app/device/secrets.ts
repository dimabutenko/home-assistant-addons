// Pure helpers of the secrets UI (task 14): completion, masking, names. No DOM, no network.

const NAME_RE = /^[A-Za-z0-9_]{1,64}$/;

/** Secret names are `[A-Za-z0-9_]{1,64}`; `file` is the reserved raw-file route. */
export function validSecretName(name: any) {
  return NAME_RE.test(name) && name !== 'file';
}

/**
 * Completion for the device YAML. `before` = the line text left of the cursor.
 * -> `{offset, options: [{label, apply?}]}` (offset = index in `before` where the replaced text starts) or null.
 * After `!secret ` the stored names are offered; after a lone `!` (in value position) the `!secret ` tag itself.
 */
export function secretCompletion(before: any, names: any) {
  const named = /(?:^|[:\-]\s+|^\s*-\s+)!secret[ \t]+([A-Za-z0-9_]*)$/.exec(before);
  if (named) {
    const typed = named[1];
    const options = names.filter((n: string) => n.startsWith(typed)).map((n: string) => ({ label: n }));
    return options.length ? { offset: before.length - typed.length, options } : null;
  }
  const bang = /(?:^|[:\-]\s+)(!\w*)$/.exec(before);
  if (bang && '!secret'.startsWith(bang[1]) && names.length) {
    return { offset: before.length - bang[1].length, options: [{ label: '!secret', apply: '!secret ' }] };
  }
  return null;
}

/** Display form of a raw secrets file: every value replaced by dots, names and comments kept. */
export function maskSecretsText(text: any) {
  const dots = '••••••';
  return text.split('\n').map((line: string) => {
    if (/^\s*#/.test(line) || line.trim() === '') return line;
    // a value continued on an indented line (block or multi-line scalar): mask the whole line
    if (/^\s+\S/.test(line)) return `${/^\s*/.exec(line)![0]}${dots}`;
    const m = /^([^:#\s][^:]*:)(\s*)(.*)$/.exec(line);
    return m && m[3] ? `${m[1]}${m[2]}${dots}` : line;
  }).join('\n');
}

/** `<component>_<field>` made of allowed characters, made unique among `existing` (`_2`, `_3`, ...). */
export function suggestSecretName(base: any, existing: any) {
  const root = String(base).replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 58) || 'secret';
  const taken = new Set(existing);
  let name = root;
  for (let i = 2; taken.has(name) || name === 'file'; i++) name = `${root}_${i}`;
  return name;
}

/** The "move to secrets" rewrite: a literal string value in `obj[key]` becomes a `!secret` marker. */
export function moveToSecret(obj: any, key: any, name: any) {
  const value = obj[key];
  if (typeof value !== 'string' || value === '') return null;
  obj[key] = { $secret: name };
  return value;
}
