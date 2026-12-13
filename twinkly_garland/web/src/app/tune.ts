// The settings of the open tab: the groups of one layer, or of the whole effect.
import { Component, computed, inject } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSliderModule } from '@angular/material/slider';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Layer } from './api';
import { Colours } from './colours';
import { Fine, shortValue } from './fine';
import { Help } from './help';
import { n, t } from './i18n';
import { Pattern } from './pattern';
import { Sensors } from './sensors';
import { Setting } from './setting';
import { Store } from './store';

const MAPPINGS = [['plane', n('front view')], ['apex', n('from the tip')], ['cone', n('around the cone')], ['wrap', n('wrapped')]];
const BLENDS = [['normal', n('cover')], ['add', n('add light')], ['screen', n('add softly')], ['multiply', n('tint')], ['max', n('brightest wins')], ['over', n('on top')]];
const MASKS = [['none', n('everywhere')], ['x', n('left to right')], ['y', n('bottom to top')], ['radial', n('from the centre')]];

@Component({
  selector: 'app-tune',
  imports: [MatButtonToggleModule, MatCardModule, MatCheckboxModule, MatFormFieldModule, MatSelectModule, MatSliderModule, Fine,
    Help, Setting, MatButtonModule, MatIconModule, Colours, Pattern, Sensors],
  templateUrl: './tune.html',
  styles: `
    :host { display: block; }
    .choice { display: flex; align-items: center; gap: 4px; margin-bottom: 12px; }
    .choice mat-form-field { flex: 1; min-width: 0; }
    .reading + .reading { border-top: 1px solid var(--mat-sys-outline-variant); margin-top: 8px; }`,
})
export class Tune {
  protected store = inject(Store);
  protected readonly t = t;
  protected readonly short = shortValue;
  protected readonly mappings = MAPPINGS;
  protected readonly blends = BLENDS;
  protected readonly masks = MASKS;

  protected readonly shapes = [n('any'), n('wall'), n('tree')];
  /** The open layer, -1 on the tab of the whole effect. */
  readonly index = computed(() => Math.min(this.store.tab(), this.layers().length - 1));
  readonly layers = computed(() => this.store.item()!.layers);
  readonly layer = computed<Layer | undefined>(() => this.layers()[this.index()]);
  readonly type = computed(() => this.store.data()!.types[this.layer()!.type]);

  private shown = (o: { show?: Record<string, string[]>[] }) =>
    !o.show || o.show.some(c => Object.entries(c).every(([k, v]) => v.includes(this.layer()!.params[k])));
  readonly params = computed(() => this.type().params.filter(this.shown));
  readonly choices = computed(() => Object.entries(this.type().choices).filter(([, c]) => this.shown(c)));
  readonly ownPalette = computed(() => Array.isArray(this.layer()?.palette));

  setShape(v: string) { this.store.change(i => { i.shape = v; }, false); }
  palTitle(p: { name: string; builtin?: boolean }) { return p.builtin ? t(p.name) : p.name; }

  setPlace = (id: string, k: 'x' | 'y', v: number) => (l: Layer) => { l.readings!.find(r => r.id === id)![k] = v; };
  setMapping = (v: string) => (l: Layer) => { l.mapping = v; };
  setChoice = (k: string, v: string) => (l: Layer) => { l.params[k] = v; };
  setPalette = (v: string) => (l: Layer) => { if (v !== 'own') l.palette = v || null; };
  setBlend = (v: string) => (l: Layer) => { l.blend = v; };
  setMask = (k: 'type' | 'from' | 'to' | 'invert', v: string | number | boolean) => (l: Layer) => { (l.mask as any)[k] = v; };

  edit(fn: (l: Layer) => void) {
    const id = this.layer()!.id;
    this.store.change(item => fn(item.layers.find(l => l.id === id)!));
  }
}
