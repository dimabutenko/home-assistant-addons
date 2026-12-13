// The shell of the page: the navigation drawer and the header around the page of the route.
import { Component, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSidenavContainer, MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { api } from './api';
import { Garland } from './garland';
import { Help } from './help';
import { lang, setLang, t, tServer } from './i18n';
import { Look } from './look';
import { keepScroll } from './nav';
import { SECTIONS } from './routes';
import { Store } from './store';

const stored = () => { try { return localStorage.getItem('nav-mini'); } catch { return null; } };

@Component({
  selector: 'app-root',
  imports: [Garland, Help, Look, MatButtonModule, MatIconModule, MatListModule, MatProgressBarModule, MatSidenavModule,
    MatToolbarModule, MatTooltipModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected store = inject(Store);
  private router = inject(Router);
  private injector = inject(Injector);
  private container = viewChild.required(MatSidenavContainer);
  protected readonly t = t;
  protected readonly lang = lang;
  protected readonly setLang = setLang;
  protected readonly sections = SECTIONS;
  protected readonly busy = signal(false);
  /** Room for a drawer that stays open (the expanded window of Material 3). */
  protected readonly wide = signal(false);
  /** The open drawer of a wide screen is folded to its icons; kept in the browser. */
  private readonly mini = signal(stored() === '1');
  protected readonly collapsed = computed(() => this.wide() && this.mini());
  private readonly url = toSignal(this.router.events.pipe(filter(e => e instanceof NavigationEnd),
    map(e => e.urlAfterRedirects)), { initialValue: this.router.url });
  protected readonly editing = computed(() => this.url() === '/library/edit');
  protected readonly title = computed(() => SECTIONS.find(s => this.url() === '/' + s[0])?.[1] ?? '');

  constructor() {
    document.documentElement.lang = lang();
    const query = matchMedia('(min-width: 840px)');
    this.wide.set(query.matches);
    query.addEventListener('change', e => this.wide.set(e.matches));
    keepScroll(this.router);
    void this.store.start();
  }

  toggle() {
    this.mini.update(v => !v);
    try { localStorage.setItem('nav-mini', this.mini() ? '1' : '0'); } catch { /* no storage */ }
    // the page moves with the edge of the drawer
    afterNextRender(() => this.container().updateContentMargins(), { injector: this.injector });
  }

  back() { void this.router.navigate(['/library']); }  // unsaved changes stay: "Continue editing" in the Library

  async next() {
    this.busy.set(true);
    try {
      const out = await api<{ device: string; live?: string; error?: string }[]>('live/next', {});
      this.store.say(out.map(o => `${o.device}: ${o.live || tServer(o.error ?? '')}`).join(' · '));
    } catch (e) { this.store.fail(e); }
    this.busy.set(false);
    void this.store.loadStatus();
  }
}
