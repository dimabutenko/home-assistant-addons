// Look of the page, kept in the browser: the palette, the density and the background of the preview.
import { signal } from '@angular/core';

export const PALETTES = ['azure', 'blue', 'violet', 'magenta', 'rose', 'red', 'orange', 'yellow', 'chartreuse', 'green', 'cyan'];
export const DENSITIES = [0, -1, -2, -3];

const load = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* no storage */ } };

export const palette = signal(PALETTES.find(p => p === load('palette')) ?? PALETTES[0]);
export const density = signal(DENSITIES.find(d => String(d) === load('density')) ?? 0);
export const lightPreview = signal(load('preview') === 'light');

/** The classes of styles.scss. */
function apply() {
  const root = document.documentElement;
  root.classList.remove(...PALETTES.map(p => 'theme-' + p), ...DENSITIES.map(d => 'density' + d));
  root.classList.add('theme-' + palette(), 'density' + density());
}
apply();

export function setPalette(p: string) { palette.set(p); keep('palette', p); apply(); }
export function setDensity(d: number) { density.set(d); keep('density', String(d)); apply(); }
export function toggleLightPreview() { lightPreview.update(v => !v); keep('preview', lightPreview() ? 'light' : 'dark'); }
