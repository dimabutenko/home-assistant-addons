// The shell of the page: the navigation drawer and the header; the editor has a header of its own.
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { api } from './api';
import { Editor } from './editor';
import { Garland } from './garland';
import { Help } from './help';
import { lang, n, t, tServer } from './i18n';
import { Library } from './library';
import { Menu } from './menu';
import { View, view } from './nav';
import { Store } from './store';

// view, name, icon
const SECTIONS: [View, string, string][] = [['library', n('Library'), 'video_library'], ['garlands', n('Garlands'), 'lightbulb'],
  ['palettes', n('Palettes'), 'palette'], ['scan', n('Scan'), 'photo_camera']];

@Component({
  selector: 'app-root',
  imports: [Editor, Garland, Help, Library, MatButtonModule, MatIconModule, MatListModule, MatProgressBarModule,
    MatSidenavModule, MatToolbarModule, MatTooltipModule, Menu],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected store = inject(Store);
  protected readonly t = t;
  protected readonly sections = SECTIONS;
  protected readonly busy = signal(false);
  /** Room for a drawer that stays open (the expanded window of Material 3). */
  protected readonly wide = signal(false);
  /** The editor is shown for an effect only; without one the Library is. */
  protected readonly shown = computed<View>(() => view() === 'edit' && !this.store.item() ? 'library' : view());
  protected readonly title = computed(() => SECTIONS.find(s => s[0] === this.shown())?.[1] ?? '');

  constructor() {
    document.documentElement.lang = lang();
    const query = matchMedia('(min-width: 840px)');
    this.wide.set(query.matches);
    query.addEventListener('change', e => this.wide.set(e.matches));
    void this.store.load().then(() => { if (view() === 'edit') this.store.openLast(); });
  }

  /** The whole address: a bare "#…" would be taken from <base href>, not from the page. */
  link(v: View) { return `${location.pathname}${location.search}#${v}`; }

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
