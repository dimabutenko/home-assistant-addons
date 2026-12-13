// Look of the page, kept in the browser: light or dark, the palette, the density and the background of the preview.
import { signal } from '@angular/core';

export const PALETTES = ['azure', 'blue', 'violet', 'magenta', 'rose', 'red', 'orange', 'yellow', 'chartreuse', 'green', 'cyan'];
export const DENSITIES = [0, -1, -2, -3];
/** 'system': as the device is set. */
export const MODES = ['system', 'light', 'dark'] as const;
export type Mode = typeof MODES[number];

const load = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* no storage */ } };

export const mode = signal<Mode>(MODES.find(m => m === load('mode')) ?? 'system');
export const palette = signal(PALETTES.find(p => p === load('palette')) ?? PALETTES[0]);
export const density = signal(DENSITIES.find(d => String(d) === load('density')) ?? 0);
/** The background of the preview, #rrggbb. Dark in both themes until the user picks another: LEDs are lights. */
export const previewColor = signal(/^#[0-9a-f]{6}$/i.exec(load('preview-color') ?? '')?.[0] ?? '#0e0e11');

/** The classes of styles.scss. */
function apply() {
  const root = document.documentElement;
  root.classList.remove(...PALETTES.map(p => 'theme-' + p), ...DENSITIES.map(d => 'density' + d));
  root.classList.add('theme-' + palette(), 'density' + density());
  root.style.colorScheme = mode() === 'system' ? 'light dark' : mode();  // the colours of the theme follow it
}
apply();

export function setMode(m: Mode) { mode.set(m); keep('mode', m); apply(); }
export function setPalette(p: string) { palette.set(p); keep('palette', p); apply(); }
export function setDensity(d: number) { density.set(d); keep('density', String(d)); apply(); }
export function setPreviewColor(c: string) { previewColor.set(c); keep('preview-color', c); }
