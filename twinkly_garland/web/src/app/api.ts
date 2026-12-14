// The API of the add-on. All URLs are relative (HA ingress).
import { n, tServer } from './i18n';

export interface Param { key: string; label: string; min: number; max: number; step: number; default: number; show?: Record<string, string[]>[] }
export interface Choice { label: string; options: string[]; default: string; show?: Record<string, string[]>[] }
export interface LayerType {
  title: string; params: Param[]; choices: Record<string, Choice>; palette: string; blend?: string; jump?: string;
 
}
export interface Layer {
  id: string; type: string; mapping: string; params: Record<string, any>; palette: string | string[] | null; blend: string;
  opacity: number; base: number; mask: { type: string; from: number; to: number; invert: boolean };
}
export interface Sensor { entity: string; attribute: string; min: number; max: number; smooth: number; kick: number; auto: boolean }
export interface Bind { sensor: Sensor; from?: number; to?: number; jump?: string; color?: string; push?: string; push_to?: number }
/** A palette by name, or own colours. */
export type PaletteRef = string | string[];
export interface Colors { mode: string; palettes: PaletteRef[]; at: number[] }
export interface Item {
  name: string; shape: string; brightness: number; event: string; colors: Colors; layers: Layer[]; bind: Record<string, Bind>;
  origin?: 'addon' | 'user' | 'template';  // set by the add-on; it ignores what is sent back
}
export interface Wizard {
  items: Item[]; templates: Item[]; types: Record<string, LayerType>; palettes: Palette[];
  shapes: Record<string, string>; max_layers: number;
}
export interface Palette { name: string; builtin?: boolean; stops: [number, string][] }
export interface Status {
  name: string; host: string; online: boolean; error?: string; scanning?: boolean; mode?: string; firmware?: string;
  aspect?: number | null; shape: string; shade: number; live_fps: number; tryon?: boolean;
  live?: { scene: string; fps: number; seconds: number; compute_ms: number; relogins?: number } | null;
}
export interface SensorInfo { value: number | null; unit: string; points: number[]; lo: number; hi: number; jumps: number[]; note?: string }
export interface Entity { entity_id: string; name: string; state: string; unit: string; attributes: string[]; area: string }
/** How the state of an entity moved during the last 24 hours. */
export interface Stats { changes: number; values: number; lo: number | null; hi: number | null; peaks: number; chart: [number, number][] }
export interface ClipKeys { layout: [number, number][]; fps: number; keys: string[] }
export interface Clips { layout: [number, number][]; fps: number; clips: (string | string[])[]; keys: (string | null)[] }

export const ACTIONS: [string, string][] = [['', n('do nothing')], ['ring', n('ring at a random place')], ['flash', n('flash')],
  ['burst', n('burst of blinks')], ['comet', n('shooting star')], ['brighten', n('brighten')], ['push', n('push a slider')]];

export async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const r = await fetch('api/' + path, body === undefined ? { method: method ?? 'GET' }
    : { method: method ?? 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const text = await r.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = text; }
  if (!r.ok) {
    const d = typeof json === 'object' && json ? json.detail : json;
    if (Array.isArray(d) && d.every(o => o?.error)) throw new Error(d.map(o => `${o.device}: ${tServer(o.error)}`).join('\n'));
    throw new Error(typeof d === 'string' ? d : JSON.stringify(d));
  }
  return json as T;
}

/** An answer that does not end: a JSON a line. Each time gives the lines that have come; a silent connection is given up. */
export async function* stream<T>(path: string, stop: AbortController): AsyncGenerator<T[]> {
  let watchdog = setTimeout(() => stop.abort(), 10000);
  try {
    const r = await fetch('api/' + path, { signal: stop.signal });
    if (!r.ok) {
      const text = await r.text();
      let detail: unknown;
      try { detail = JSON.parse(text).detail; } catch { /* not from the add-on */ }
      throw new Error(typeof detail === 'string' ? detail : text);
    }
    const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      clearTimeout(watchdog);
      watchdog = setTimeout(() => stop.abort(), 10000);
      const lines = (rest + value).split('\n');
      rest = lines.pop()!;
      if (lines.length) yield lines.map(l => JSON.parse(l) as T);
    }
  } finally {
    clearTimeout(watchdog);
    stop.abort();  // whoever stops reading closes the connection
  }
}

export const stopsCss = (stops: [number, string][]) =>
  `linear-gradient(90deg, ${stops.map(s => `${s[1]} ${(s[0] * 100).toFixed(0)}%`).join(', ')})`;

export const bytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

/** The frames of a thumbnail: a string a frame, or one packed string (`clip_wire` of the add-on says how). */
export async function unpackClip(clip: string | string[], leds: number): Promise<Uint8Array[]> {
  if (typeof clip !== 'string') return clip.map(bytes);
  const stream = new Blob([bytes(clip) as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  const changes = new Uint8Array(await new Response(stream).arrayBuffer());
  const size = 3 * leds, count = changes.length / size;
  const frames = Array.from({ length: count }, () => new Uint8Array(size));
  for (let c = 0; c < size; c++) {
    let value = 0;
    for (let k = 0; k < count; k++) frames[k][c] = value += changes[c * count + k];  // wraps round at 256, as packed
  }
  return frames;
}
