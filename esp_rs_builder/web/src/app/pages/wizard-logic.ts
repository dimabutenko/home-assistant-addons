// Pure parts of the "Create device" wizard: board catalog (filter, sections), name rules, Wi-Fi secrets, starter YAML.
import { BoardSchema } from '../api/types';

export interface ChipFilter {
  id: string;
  label: string;
}

/** Chip family of a board: a derived board names its chip in `chip_base`, a chip-level board is its own family. */
export function chipOf(b: BoardSchema): string {
  return b.chip_base ?? b.id;
}

/** Filter chips, one per chip family present in the schemas (label = the chip-level schema's label). */
export function chipsOf(boards: BoardSchema[]): ChipFilter[] {
  const label = new Map(boards.filter((b) => !b.chip_base).map((b) => [b.id, b.label]));
  const ids = [...new Set(boards.map(chipOf))];
  return ids.map((id) => ({ id, label: label.get(id) ?? id })).sort((a, b) => a.label.localeCompare(b.label));
}

/** Search matches label, id, chip and tags (case-insensitive); the chip filter is ANDed. `chip` empty = all. */
export function filterBoards(boards: BoardSchema[], q: string, chip: string): BoardSchema[] {
  const needle = q.trim().toLowerCase();
  return boards.filter((b) => {
    if (chip && chipOf(b) !== chip) return false;
    if (!needle) return true;
    return [b.label, b.id, chipOf(b), ...(b.tags ?? [])].some((t) => t.toLowerCase().includes(needle));
  });
}

/** "Featured" = boards with `featured: true`; everything else is "Other boards". Both sorted by label. */
export function sectionsOf(boards: BoardSchema[]): { featured: BoardSchema[]; other: BoardSchema[] } {
  const byLabel = (a: BoardSchema, b: BoardSchema) => a.label.localeCompare(b.label);
  return {
    featured: boards.filter((b) => b.featured === true).sort(byLabel),
    other: boards.filter((b) => b.featured !== true).sort(byLabel),
  };
}

/** One-line card text: the first sentence of the description (the rest is source notes), capped. */
export function shortDescription(description: string | undefined, max = 110): string {
  if (!description) return '';
  const first = description.split(/\.(?:\s|$)/)[0]?.trim() ?? '';
  return first.length > max ? first.slice(0, max - 1).trimEnd() + '…' : first;
}

/** "More info" link: the board's `url`, else the first https URL in its description; only `https:` is ever opened. */
export function moreInfoUrl(b: BoardSchema): string | null {
  const candidates = [b.url, ...(b.description?.match(/https:\/\/[^\s)]+/g) ?? [])];
  for (const c of candidates) {
    if (!c) continue;
    try {
      const u = new URL(c.replace(/[.,;]+$/, ''));
      if (u.protocol === 'https:') return u.href;
    } catch {
      /* not a URL */
    }
  }
  return null;
}

/**
 * Lenient normalisation while the user types a device name: lower-case, anything else becomes '-'. A trailing '-'
 * is kept so "living-" can still become "living-room"; `idProblem` of the dashboard logic is the actual rule.
 */
export function typedId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 63);
}

/** Device id for an imported file: its name without the extension. */
export function idFromFileName(fileName: string): string {
  return typedId(fileName.replace(/\.(ya?ml)$/i, '')).replace(/-+$/, '');
}

export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;

export const WIFI_SSID_SECRET = 'wifi_ssid';
export const WIFI_PASSWORD_SECRET = 'wifi_password';

/** `base`, else `base_2`, `base_3`, ...: never reuses a name that exists (other devices may depend on it). */
export function freeSecretName(base: string, existing: readonly string[]): string {
  if (!existing.includes(base)) return base;
  for (let n = 2; ; n++) if (!existing.includes(`${base}_${n}`)) return `${base}_${n}`;
}

/** Limits of the `wifi` component schema (SSID 1-32, password 8-63 characters). */
export function wifiProblem(ssid: string, password: string): string | null {
  if (!ssid) return 'Enter the network name (SSID)';
  if (new TextEncoder().encode(ssid).length > 32) return 'The SSID is at most 32 bytes long';
  if (password.length < 8) return 'The password needs at least 8 characters';
  if (password.length > 63) return 'The password is at most 63 characters long';
  return null;
}

/** Names of the secrets a device refers to; the values never enter the YAML. */
export interface WifiSecrets {
  ssid: string;
  password: string;
}

export interface StarterInput {
  id: string;
  board: BoardSchema;
  wifi?: WifiSecrets | null;
}

const YAML_WORDS = new Set(['y', 'n', 'yes', 'no', 'on', 'off', 'true', 'false', 'null']);

/** Plain scalar when it is safe, otherwise double-quoted (ids like `123`, `yes` or `1e3` would not stay strings). */
function scalar(v: string): string {
  return /^[a-z][a-z0-9_-]*$/.test(v) && !YAML_WORDS.has(v) ? v : JSON.stringify(v);
}

/** The board's own user LED (an `onboard[]` entry named like a LED), or null. */
export function onboardLed(b: BoardSchema): { id: string; gpio: number; active_low: boolean } | null {
  const led = b.onboard?.find((o) => /(^|_)led$/.test(o.id));
  return led ? { id: led.id, gpio: led.gpio, active_low: led.active_low === true } : null;
}

/**
 * Starter YAML of a new device: name, board, Wi-Fi with `!secret` references (never literals) when the board has
 * Wi-Fi and secrets were chosen, and a GPIO switch on the board's user LED. (`status_led` is an ESPHome stub that
 * cannot be built, so the LED is a real `switch` the user can toggle from Home Assistant.)
 */
export function starterYaml(i: StarterInput): string {
  const out = [`name: ${scalar(i.id)}`, `board: ${scalar(i.board.id)}`];
  if (i.wifi && i.board.wifi !== false) {
    out.push('', 'wifi:', `  ssid: !secret ${i.wifi.ssid}`, `  password: !secret ${i.wifi.password}`);
  }
  const led = onboardLed(i.board);
  if (led) {
    out.push('', 'switch:', '  - platform: gpio', `    id: ${scalar(led.id)}`, '    name: User LED', `    pin: ${led.gpio}`);
    if (led.active_low) out.push('    inverted: true');
  }
  return out.join('\n') + '\n';
}
