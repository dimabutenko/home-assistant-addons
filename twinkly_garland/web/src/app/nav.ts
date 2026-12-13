// The open view, kept in the address (#library), so that "back" of the browser and of the phone works.
import { signal } from '@angular/core';

export const VIEWS = ['library', 'edit', 'garlands', 'palettes', 'scan'] as const;
export type View = typeof VIEWS[number];

const read = (): View => VIEWS.find(v => '#' + v === location.hash) ?? 'library';
export const view = signal<View>(read());
/** Where the Library was scrolled to when it was left. */
export let libraryScroll = 0;

function show(v: View) {
  if (v === view()) return;
  if (view() === 'library') libraryScroll = scrollY;
  view.set(v);
  if (v !== 'library') scrollTo(0, 0);
}
addEventListener('hashchange', () => show(read()));
export function go(v: View) { show(v); location.hash = v; }
