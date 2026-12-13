// The shell of the page: the header and the tabs; the editor has a header of its own.
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { api } from './api';
import { Editor } from './editor';
import { Garland } from './garland';
import { Help } from './help';
import { lang, n, t, tServer } from './i18n';
import { Library } from './library';
import { Menu } from './menu';
import { View, go, view } from './nav';
import { Store } from './store';

// view, name, icon: on a phone the names of four tabs do not fit, the icons stand for them
const TABS: [View, string, string][] = [['library', n('Library'), 'video_library'], ['garlands', n('Garlands'), 'lightbulb'],
  ['palettes', n('Palettes'), 'palette'], ['scan', n('Scan'), 'photo_camera']];

@Component({
  selector: 'app-root',
  imports: [Editor, Garland, Help, Library, MatButtonModule, MatIconModule, MatTabsModule, MatToolbarModule, Menu],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected store = inject(Store);
  protected readonly t = t;
  protected readonly go = go;
  protected readonly tabs = TABS;
  protected readonly busy = signal(false);
  /** The editor is shown for an effect only; without one the Library is. */
  protected readonly shown = computed<View>(() => view() === 'edit' && !this.store.item() ? 'library' : view());

  constructor() {
    document.documentElement.lang = lang();
    void this.store.load().then(() => { if (view() === 'edit') this.store.openLast(); });
  }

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
