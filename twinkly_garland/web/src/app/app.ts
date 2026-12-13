import { createNoopScrollStrategy } from '@angular/cdk/overlay';
import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Layer } from './api';
import { confirm, rename } from './confirm';
import { lang, setLang, t } from './i18n';
import { Preview } from './preview';
import { SensorPanel } from './sensor';
import { SensorScreen } from './sensor-screen';
import { Store } from './store';
import { DENSITIES, MODES, PALETTES, density, mode, palette, setDensity, setMode, setPalette } from './theme';
import { Tune } from './tune';
import { Variations } from './variations';

@Component({
  selector: 'app-root',
  imports: [MatButtonModule, MatFormFieldModule, MatIconModule, MatMenuModule, MatSelectModule, MatTabsModule,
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
  private main = viewChild.required<ElementRef<HTMLElement>>('main');
  private side = viewChild<ElementRef<HTMLElement>>('side');
  private sensor?: MatBottomSheetRef<SensorScreen>;
  private sheet = inject(MatBottomSheet);
  protected readonly themes = { MODES, PALETTES, DENSITIES, mode, palette, density, setMode, setPalette, setDensity };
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
    effect(onCleanup => {
      const side = this.side()?.nativeElement;
      if (!side) return;
      const observer = new ResizeObserver(() => { side.style.top = `min(var(--bar), calc(100dvh - ${side.offsetHeight}px))`; });
      observer.observe(side);
      onCleanup(() => observer.disconnect());
    });
    // the sensor follows store.open: a sheet from the bottom on a phone, the side panel on a wide screen
    effect(() => {
      const slot = this.store.open(), wide = this.wide();
      untracked(() => {
        if (slot === null || wide) {
          const ref = this.sensor;
          this.sensor = undefined;
          ref?.dismiss();
          return;
        }
        if (!this.sensor) this.openSheet();
      });
    });
  }

  /** The sheet ends where the preview does, so that "try by hand" is seen. */
  private openSheet() {
    const stage = this.main().nativeElement.querySelector<HTMLElement>('.stage')!;
    const preview = stage.querySelector<HTMLElement>('app-preview')!;
    const bar = document.querySelector<HTMLElement>('.bar')!.offsetHeight;
    scrollTo({ top: Math.max(scrollY, stage.getBoundingClientRect().top + scrollY - bar) });
    const height = `${Math.round(Math.max(innerHeight - preview.getBoundingClientRect().bottom, innerHeight / 2))}px`;
    // no scroll blocking: it would move the preview, which sticks to the page
    const ref = this.sheet.open(SensorScreen, { height, maxHeight: height, autoFocus: 'dialog',
      backdropClass: 'cdk-overlay-transparent-backdrop', scrollStrategy: createNoopScrollStrategy() });
    this.sensor = ref;
    ref.afterDismissed().subscribe(() => {
      if (this.sensor !== ref) return;
      this.sensor = undefined;
      this.store.open.set(null);
    });
  }

  /** One column is too narrow for the names of several layers: the tabs are numbers, the name is above the settings. */
  protected numbers() { return !this.columns() && this.store.item()!.layers.length > 1; }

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
