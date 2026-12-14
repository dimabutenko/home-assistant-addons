// What the pages of the shell share about the window: its width and where a list was scrolled to.
import { signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

const query = matchMedia('(min-width: 840px)');
/** Room for a drawer that stays open and for two columns (the expanded window of Material 3). */
export const wide = signal(query.matches);
query.addEventListener('change', e => wide.set(e.matches));

/** The pages with a long list: they come back where they were left. The window scrolls, not an element of the shell. */
const LISTS = ['/library', '/templates', '/palettes'];
export const scrolled: Record<string, number> = {};

export function keepScroll(router: Router) {
  router.events.subscribe(e => {
    if (e instanceof NavigationStart && LISTS.includes(router.url)) scrolled[router.url] = scrollY;
    if (e instanceof NavigationEnd && !LISTS.includes(e.urlAfterRedirects)) scrollTo(0, 0);
  });
}
