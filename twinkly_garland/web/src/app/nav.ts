// The window scrolls, not an element of the shell: where the Library was is kept here.
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

/** Where the Library was scrolled to when it was left. */
export let libraryScroll = 0;

export function keepScroll(router: Router) {
  router.events.subscribe(e => {
    if (e instanceof NavigationStart && router.url === '/library') libraryScroll = scrollY;
    if (e instanceof NavigationEnd && e.urlAfterRedirects !== '/library') scrollTo(0, 0);
  });
}
