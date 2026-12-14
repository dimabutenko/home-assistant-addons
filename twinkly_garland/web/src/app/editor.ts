// The effect editor: the preview, the settings of a layer or of the whole effect and the sensor of a setting.
import { createNoopScrollStrategy } from '@angular/cdk/overlay';
import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { Layer } from './api';
import { confirm, rename } from './confirm';
import { t } from './i18n';
import { Preview } from './preview';
import { SensorPanel } from './sensor';
import { SensorScreen } from './sensor-screen';
import { Store } from './store';
import { Tune } from './tune';
import { chooseGarlands } from './tryon-dialog';
import { Variants, Variations } from './variations';

@Component({
  selector: 'app-editor',
  imports: [MatButtonModule, MatIconModule, MatTabsModule, MatToolbarModule, MatTooltipModule, NgTemplateOutlet, Preview,
    SensorPanel, Tune, Variations],
  templateUrl: './editor.html',
  host: { '(document:click)': 'fold($event)', '(document:keydown.escape)': 'dial.set(false)' },
  styleUrl: './editor.scss',
})
export class Editor {
  protected store = inject(Store);
  protected tryOn = this.store.tryOn;
  private dialog = inject(MatDialog);
  private router = inject(Router);
  protected readonly t = t;
  /** A wide screen: the sensor and the variants are a panel beside the page, not a screen of its own. */
  protected readonly wide = signal(false);
  /** Room for two columns (less with the panel open): the preview on the left, the settings on the right. */
  protected readonly columns = signal(false);
  private main = viewChild.required<ElementRef<HTMLElement>>('main');
  private side = viewChild<ElementRef<HTMLElement>>('side');
  private sheet = inject(MatBottomSheet);
  /** The sheet of a narrow screen and what it holds. */
  private shown?: { ref: MatBottomSheetRef; what: 'sensor' | 'variants' };
  protected variants = inject(Variants);
  /** The other actions are unfolded above the main button. */
  protected readonly dial = signal(false);

  constructor() {
    this.store.showPreview();
    const query = matchMedia('(min-width: 1200px)');
    this.wide.set(query.matches);
    query.addEventListener('change', e => this.wide.set(e.matches));
    // a closed tab, another page and "back" all end the try-on
    const leave = () => { this.tryOn.stop(); this.store.stopPreview(); };
    addEventListener('pagehide', leave);
    inject(DestroyRef).onDestroy(() => {
      removeEventListener('pagehide', leave);
      this.closeSheet();
      this.variants.close();
      this.store.open.set(null);
      this.tryOn.stop();
      this.store.hidePreview();
    });
    effect(() => {
      const item = this.store.item();
      if (item) untracked(() => this.tryOn.change(item));
    });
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
    // the sensor of a setting takes the place of the variants
    effect(() => {
      if (this.store.open() !== null) untracked(() => this.variants.close());
    });
    // the sensor follows store.open, the variants their panel: a sheet from the bottom on a phone, the side panel on a wide screen
    effect(() => {
      const slot = this.store.open(), varying = this.variants.open(), wide = this.wide();
      const what = wide ? null : slot !== null ? 'sensor' : varying ? 'variants' : null;
      untracked(() => {
        if (this.shown?.what === (what ?? undefined)) return;
        this.closeSheet();
        if (what) this.openSheet(what);
      });
    });
  }

  private closeSheet() {
    const shown = this.shown;
    this.shown = undefined;
    this.main().nativeElement.classList.remove('under-sheet');
    shown?.ref.dismiss();
  }

  /** The sheet ends where the preview does, so that "try by hand" and the variant taken are seen. */
  private openSheet(what: 'sensor' | 'variants') {
    const main = this.main().nativeElement;
    const stage = main.querySelector<HTMLElement>('.stage')!;
    const preview = stage.querySelector<HTMLElement>('app-preview')!;
    const bar = document.querySelector<HTMLElement>('.bar')!.offsetHeight;
    // in two columns the preview is as tall as the window: smaller, to leave room for the variants
    if (what === 'variants') main.classList.add('under-sheet');
    scrollTo({ top: Math.max(scrollY, stage.getBoundingClientRect().top + scrollY - bar) });
    const height = `${Math.round(Math.max(innerHeight - preview.getBoundingClientRect().bottom, innerHeight / 2))}px`;
    // no scroll blocking: it would move the preview, which sticks to the page. The variants have no backdrop:
    // a tap beside them must not throw the sets away, and try-on can be turned on and off meanwhile.
    const config = { height, maxHeight: height, autoFocus: 'dialog', scrollStrategy: createNoopScrollStrategy() };
    const ref: MatBottomSheetRef = what === 'sensor'
      ? this.sheet.open(SensorScreen, { ...config, backdropClass: 'cdk-overlay-transparent-backdrop' })
      : this.sheet.open(Variations, { ...config, hasBackdrop: false });
    this.shown = { ref, what };
    ref.afterDismissed().subscribe(() => {
      if (this.shown?.ref !== ref) return;
      this.closeSheet();
      if (what === 'sensor') this.store.open.set(null); else this.variants.close();
    });
  }

  /** One column is too narrow for the names of several layers: the tabs are numbers, the name is above the settings. */
  protected numbers() { return !this.columns() && this.store.item()!.layers.length > 1; }

  title(l: Layer, n: number) {
    const title = t(this.store.data()!.types[l.type].title);
    return this.store.item()!.layers.length > 1 ? `${n + 1}. ${title}` : title;
  }

  async rename() {
    const name = await rename(this.dialog, this.store.item()!.name);
    if (name && name !== this.store.item()!.name) this.store.change(i => { i.name = name; }, false);
  }

  /** A press outside of the buttons folds them. */
  protected fold(e: Event) {
    if (!(e.target as HTMLElement).closest('.fabs')) this.dial.set(false);
  }

  async chooseGarlands() {
    const on = this.tryOn.on();
    const names = await chooseGarlands(this.dialog, { on, chosen: on ? this.tryOn.held() : [this.store.device()] });
    const item = this.store.item();
    // not after the editor was left
    if (names && item && this.main().nativeElement.isConnected) await this.tryOn.start(names, item);
  }

  async remove() {
    const name = this.store.orig()!;
    if (await confirm(this.dialog, t('Delete "{name}"?', { name }), t('Delete')) && await this.store.remove(name)) void this.router.navigate(['/library']);
  }
}
