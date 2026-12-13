// The Tune card of one layer.
import { Component, computed, inject, linkedSignal } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSliderModule } from '@angular/material/slider';
import { MatTabsModule } from '@angular/material/tabs';
import { Layer } from './api';
import { Help } from './help';
import { t } from './i18n';
import { Setting } from './setting';
import { Store } from './store';

const MAPPINGS = [['plane', 'front view'], ['apex', 'from the tip'], ['cone', 'around the cone'], ['wrap', 'wrapped']];
const BLENDS = [['normal', 'cover'], ['add', 'add light'], ['screen', 'add softly'], ['multiply', 'tint'], ['max', 'brightest wins'], ['over', 'on top']];
const MASKS = [['none', 'everywhere'], ['x', 'left to right'], ['y', 'bottom to top'], ['radial', 'from the centre']];

@Component({
  selector: 'app-tune',
  imports: [MatCardModule, MatCheckboxModule, MatFormFieldModule, MatSelectModule, MatSliderModule,
    MatTabsModule, Help, Setting],
  templateUrl: './tune.html',
  styles: `
    .choice { display: flex; align-items: center; gap: 4px; margin-bottom: 12px; }
    .choice mat-form-field { flex: 1; min-width: 0; }`,
})
export class Tune {
  protected store = inject(Store);
  protected readonly t = t;
  protected readonly mappings = MAPPINGS;
  protected readonly blends = BLENDS;
  protected readonly masks = MASKS;

  // the first layer again when another effect is opened
  readonly index = linkedSignal({ source: () => this.store.orig(), computation: () => 0 });
  readonly layers = computed(() => this.store.item()!.layers);
  readonly layer = computed(() => this.layers()[Math.min(this.index(), this.layers().length - 1)]);
  readonly type = computed(() => this.store.data()!.types[this.layer().type]);

  private shown = (o: { show?: Record<string, string[]>[] }) =>
    !o.show || o.show.some(c => Object.entries(c).every(([k, v]) => v.includes(this.layer().params[k])));
  readonly params = computed(() => this.type().params.filter(this.shown));
  readonly choices = computed(() => Object.entries(this.type().choices).filter(([, c]) => this.shown(c)));
  readonly ownPalette = computed(() => Array.isArray(this.layer().palette));

  title(l: Layer, n: number) { return t('Layer {n}: {title}', { n: n + 1, title: t(this.store.data()!.types[l.type].title) }); }
  palTitle(p: { name: string; builtin?: boolean }) { return p.builtin ? t(p.name) : p.name; }

  setMapping = (v: string) => (l: Layer) => { l.mapping = v; };
  setChoice = (k: string, v: string) => (l: Layer) => { l.params[k] = v; };
  setPalette = (v: string) => (l: Layer) => { if (v !== 'own') l.palette = v || null; };
  setBlend = (v: string) => (l: Layer) => { l.blend = v; };
  setMask = (k: 'type' | 'from' | 'to' | 'invert', v: string | number | boolean) => (l: Layer) => { (l.mask as any)[k] = v; };

  edit(fn: (l: Layer) => void) {
    const id = this.layer().id;
    this.store.change(item => fn(item.layers.find(l => l.id === id)!));
  }
}
