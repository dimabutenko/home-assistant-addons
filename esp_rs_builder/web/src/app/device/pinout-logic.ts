import { BoardSchema } from '../api/types';

export type PinKind = 'gpio' | 'pad' | 'power' | 'ground' | 'reset' | 'other';

export interface PinoutItem {
  key: string;
  kind: PinKind;
  label: string;
  /** `GPIO<n>` for GPIO pins, empty for fixed pins. */
  sub: string;
  side: 'left' | 'right';
  /** Centre of the pin dot in drawing units. */
  cx: number;
  cy: number;
  /** Tooltip text. */
  hint: string;
}

export interface Pinout {
  width: number;
  height: number;
  /** The board body rectangle. */
  body: { x: number; y: number; w: number; h: number };
  items: PinoutItem[];
  /** Legend entries for the kinds that are actually drawn. */
  legend: PinKind[];
}

const BODY_X = 90;
const BODY_W = 140;
const TOP = 36; // room for the USB-C connector
const PAD_Y = 14;

const KIND_HINT: Record<PinKind, string> = {
  gpio: 'GPIO pin',
  pad: 'GPIO pad (needs soldering)',
  power: 'Power pin (not assignable)',
  ground: 'Ground pin (not assignable)',
  reset: 'Reset pin (not assignable)',
  other: 'Fixed pin (not assignable)',
};

/** Legend order. */
const KIND_ORDER: PinKind[] = ['gpio', 'pad', 'power', 'ground', 'reset', 'other'];

/**
 * The drawing model of a board: every pin with a `ui` position (GPIO pins from `pins`, non-GPIO pins from `fixed`)
 * becomes a dot on the left or right edge. Returns null when the board draws nothing (chip-level boards).
 */
export function buildPinout(board: BoardSchema | null | undefined): Pinout | null {
  if (!board) return null;
  const items: PinoutItem[] = [];
  const place = (ui: { side?: string; x?: number; y?: number } | undefined) => {
    if (!ui || (ui.side !== 'left' && ui.side !== 'right') || typeof ui.y !== 'number') return null;
    const side = ui.side;
    return { side, cx: side === 'left' ? BODY_X : BODY_X + BODY_W, cy: TOP + ui.y } as const;
  };
  for (const p of board.pins ?? []) {
    const at = place(p.ui);
    if (!at) continue;
    const pad = p.flags?.includes('pad') ?? false;
    const kind: PinKind = pad ? 'pad' : 'gpio';
    const label = p.label ?? `GPIO${p.gpio}`;
    items.push({ key: `gpio${p.gpio}`, kind, label, sub: `GPIO${p.gpio}`, ...at, hint: `${label} - GPIO${p.gpio}: ${KIND_HINT[kind]}` });
  }
  for (const f of board.fixed ?? []) {
    const at = place(f.ui);
    if (!at) continue;
    const kind: PinKind = (KIND_ORDER as string[]).includes(f.kind) ? (f.kind as PinKind) : 'other';
    items.push({ key: `fixed-${f.id}`, kind, label: f.label, sub: '', ...at, hint: `${f.label}: ${f.note ?? KIND_HINT[kind]}` });
  }
  if (!items.length) return null;
  items.sort((a, b) => a.cy - b.cy || (a.side === 'left' ? -1 : 1));
  const bottom = Math.max(...items.map((i) => i.cy)) + PAD_Y;
  const kinds = new Set(items.map((i) => i.kind));
  return {
    width: BODY_X * 2 + BODY_W,
    height: bottom + 8,
    body: { x: BODY_X, y: 8, w: BODY_W, h: bottom - 8 },
    items,
    legend: KIND_ORDER.filter((k) => kinds.has(k)),
  };
}

export function kindLabel(kind: PinKind): string {
  return { gpio: 'GPIO', pad: 'Pad (solder)', power: 'Power', ground: 'Ground', reset: 'Reset', other: 'Fixed' }[kind];
}
