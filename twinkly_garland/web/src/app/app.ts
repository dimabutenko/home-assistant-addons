import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatTabsModule } from '@angular/material/tabs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Layer } from './api';
import { confirm, rename } from './confirm';
import { lang, setLang, t } from './i18n';
import { Preview } from './preview';
import { SensorPanel } from './sensor';
import { SensorScreen } from './sensor-screen';
import { Store } from './store';
import { Tune } from './tune';
import { Variations } from './variations';

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatMenuModule, MatSelectModule, MatSidenavModule, MatTabsModule,
    MatToolbarModule, NgTemplateOutlet, Preview, SensorPanel, Tune, Variations],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected store = inject(Store);
  private dialog = inject(MatDialog);
  protected readonly t = t;
  protected readonly lang = lang;
  protected readonly setLang = setLang;
  /** A wide screen: the sensor is a panel beside the page, not a screen of its own. */
  protected readonly wide = signal(false);
  /** Room for two columns (less with the panel open): the preview on the left, the settings on the right. */
  protected readonly columns = signal(false);
  /** The slot in the side panel, kept while it slides away. */
  protected readonly shown = signal<string | null>(null);
  private main = viewChild.required<ElementRef<HTMLElement>>('main');
  private sensor?: MatDialogRef<SensorScreen>;
  protected readonly variations = viewChild(Variations);

  constructor() {
    document.documentElement.lang = lang();
    void this.store.load();
    const query = matchMedia('(min-width: 900px)');
    this.wide.set(query.matches);
    query.addEventListener('change', e => this.wide.set(e.matches));
    inject(DestroyRef).onDestroy(() => this.store.stopPreview());
    addEventListener('pagehide', () => this.store.stopPreview());
    effect(onCleanup => {
      const observer = new ResizeObserver(([e]) => this.columns.set(e.contentRect.width >= 700));
      observer.observe(this.main().nativeElement);
      onCleanup(() => observer.disconnect());
    });
    // the sensor follows store.open: a whole screen on a phone, the side panel on a wide one
    effect(() => {
      const slot = this.store.open(), wide = this.wide();
      untracked(() => {
        if (wide && slot !== null) this.shown.set(slot);
        if (slot === null || wide) {
          const ref = this.sensor;
          this.sensor = undefined;
          ref?.close();
          return;
        }
        if (this.sensor) return;
        const ref = this.dialog.open(SensorScreen,
          { width: '100vw', maxWidth: '100vw', height: '100dvh', maxHeight: '100dvh', autoFocus: 'dialog', panelClass: 'screen' });
        this.sensor = ref;
        ref.afterClosed().subscribe(() => {
          if (this.sensor !== ref) return;
          this.sensor = undefined;
          this.store.open.set(null);
        });
      });
    });
  }

  title(l: Layer, n: number) {
    const title = t(this.store.data()!.types[l.type].title);
    return this.store.item()!.layers.length > 1 ? `${n + 1}. ${title}` : title;
  }

  async choose(select: MatSelect, name: string) {
    if (this.store.dirty() && !await confirm(this.dialog, t('Drop the unsaved changes of "{name}"?', { name: this.store.orig() }), t('Discard'))) {
      select.value = this.store.orig();
      return;
    }
    this.store.edit(this.store.data()!.items.find(i => i.name === name)!);
  }

  async rename() {
    const name = await rename(this.dialog, this.store.item()!.name);
    if (name && name !== this.store.item()!.name) this.store.change(i => { i.name = name; }, false);
  }

  async remove() {
    if (await confirm(this.dialog, t('Delete "{name}"?', { name: this.store.orig() }), t('Delete'))) await this.store.remove();
  }
}
