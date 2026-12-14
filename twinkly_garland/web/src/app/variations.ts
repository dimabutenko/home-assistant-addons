// Random variants of the effect: a panel beside the page on a wide screen, a sheet under the preview below that.
import { Component, Injectable, computed, inject, signal } from '@angular/core';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Clips, Item, api, unpackClip } from './api';
import { Help } from './help';
import { n, t } from './i18n';
import { Leds } from './leds';
import { Store } from './store';

/** What a variant changes in the effect. */
type Look = Pick<Item, 'layers' | 'colors'>;
interface Tile { look: Look; frames: Uint8Array[]; key: string }
/** One answer of the add-on; `base` is the effect it was made from. */
interface VariantSet { base: Item; layout: [number, number][]; fps: number; tiles: Tile[] }

const key = (l: Look) => JSON.stringify([l.layers, l.colors]);
const look = (i: Look): Look => structuredClone({ layers: i.layers, colors: i.colors });

/** The state of the panel, kept while it moves between the side of the page and the sheet. */
@Injectable({ providedIn: 'root' })
export class Variants {
  private store = inject(Store);
  readonly open = signal(false);
  readonly level = signal('remix');
  /** "colors", "speed" and ids of layers: what stays as the garland shows it. */
  readonly locks = signal<ReadonlySet<string>>(new Set());
  private readonly sets = signal<VariantSet[]>([]);
  readonly at = signal(0);
  readonly count = computed(() => this.sets().length);
  readonly set = computed(() => this.sets()[this.at()] as VariantSet | undefined);
  readonly busy = signal(false);
  /** The effect the panel was opened with. */
  private readonly start = signal<Look | null>(null);
  readonly current = computed(() => { const i = this.store.item(); return i ? key(i) : ''; });
  readonly changed = computed(() => { const s = this.start(); return !!s && key(s) !== this.current(); });
  /** The effect shown is one of the variants of the set. */
  readonly chosen = computed(() => !!this.set()?.tiles.some(v => v.key === this.current()));
  private run = 0;

  show() {
    const item = this.store.item();
    if (!item || this.open()) return;
    this.store.open.set(null);
    this.start.set(look(item));
    this.locks.set(new Set());
    this.sets.set([]);
    this.at.set(0);
    this.open.set(true);
    void this.make(item);
  }

  close() {
    this.run++;
    this.busy.set(false);
    this.open.set(false);
  }

  /** Other variants of the same effect; with a lock, of the one shown, so that what is seen stays. */
  again() {
    const base = this.locks().size ? undefined : this.set()?.base;
    void this.make(base ?? this.store.item()!);
  }

  more() { void this.make(this.store.item()!); }

  take(v: Look) {
    this.store.change(i => Object.assign(i, look(v)));
    this.store.picking.set(new Set());
    if (this.store.tab() >= v.layers.length) this.store.tab.set(0);
  }

  restore() { this.take(this.start()!); }

  private async make(from: Item) {
    const run = ++this.run, base = structuredClone(from), device = this.store.device();
    // a lock of a layer that is gone would be refused
    const locks = [...this.locks()].filter(l => l === 'colors' || l === 'speed' || base.layers.some(x => x.id === l));
    this.busy.set(true);
    try {
      const { items } = await api<{ items: Item[] }>('wizard/variations', { item: base, device, level: this.level(), locks });
      const r = await api<Clips>('wizard/clips', { device, items });
      const unpacked = await Promise.all(r.clips.map(c => unpackClip(c, r.layout.length)));
      if (run !== this.run) return;
      const tiles = items.map((item, k) => ({ look: look(item), frames: unpacked[k], key: key(item) }));
      this.sets.update(s => [...s, { base, layout: r.layout, fps: r.fps, tiles }]);
      this.at.set(this.count() - 1);
    } catch (e) { if (run === this.run) this.store.fail(e); }
    if (run === this.run) this.busy.set(false);
  }
}

const LEVELS = [
  { id: 'tweak', name: n('Tweak'), what: n('Changes a little: the values of the settings and the shades of the colours.') },
  { id: 'remix', name: n('Remix'), what: n('Changes a lot: settings, colours, how the layers behave and mix. The patterns stay.') },
  { id: 'new', name: n('Anew'), what: n('Changes everything, patterns too: a calm base and a bright top. A layer with a sensor keeps its pattern.') },
];

@Component({
  selector: 'app-variations',
  imports: [MatButtonModule, MatButtonToggleModule, MatChipsModule, MatIconModule, MatProgressBarModule, Help, Leds],
  host: { '[class.sheet]': '!!sheet' },
  template: `
    <div class="top">
      <div class="head">
        <span class="title">{{ t('Random variants') }}</span>
        <app-help keys="variations" title="Random variants" />
        <button matIconButton type="button" (click)="v.close()" [attr.aria-label]="t('Close')"><mat-icon>close</mat-icon></button>
      </div>
      <mat-button-toggle-group [value]="v.level()" (change)="v.level.set($event.value)" [hideSingleSelectionIndicator]="true"
                               [attr.aria-label]="t('How much to change')">
        @for (l of levels; track l.id) { <mat-button-toggle [value]="l.id">{{ t(l.name) }}</mat-button-toggle> }
      </mat-button-toggle-group>
      <p class="what">{{ t(what()) }}</p>
      <div class="locks">
        <span class="keep">{{ t('Keep') }}</span>
        <mat-chip-listbox multiple [attr.aria-label]="t('Keep')" (change)="lock($event.value)">
          @for (l of locks(); track l.id) {
            <mat-chip-option [value]="l.id" [selected]="v.locks().has(l.id)">{{ l.name }}</mat-chip-option>
          }
        </mat-chip-listbox>
      </div>
      <div class="actions">
        <button matButton="filled" type="button" [disabled]="v.busy()" (click)="v.again()">
          <mat-icon>refresh</mat-icon> {{ t('Again') }}</button>
        <button matButton="tonal" type="button" [disabled]="v.busy() || !v.chosen()" (click)="v.more()">
          <mat-icon>auto_awesome</mat-icon> {{ t('More like this') }}</button>
      </div>
      <div class="history">
        <button matButton type="button" [disabled]="!v.changed()" (click)="v.restore()">
          <mat-icon>restore</mat-icon> {{ t('As it was') }}</button>
        @if (v.count() > 1) {
          <span class="sets">
            <button matIconButton type="button" [disabled]="v.at() === 0" (click)="v.at.set(v.at() - 1)"
                    [attr.aria-label]="t('Earlier set')"><mat-icon>chevron_left</mat-icon></button>
            {{ v.at() + 1 }} / {{ v.count() }}
            <button matIconButton type="button" [disabled]="v.at() === v.count() - 1" (click)="v.at.set(v.at() + 1)"
                    [attr.aria-label]="t('Next set')"><mat-icon>chevron_right</mat-icon></button>
          </span>
        }
      </div>
      <mat-progress-bar mode="indeterminate" [class.idle]="!v.busy()" />
    </div>
    @if (v.set(); as s) {
      <div class="grid">
        @for (tile of s.tiles; track tile.key; let k = $index) {
          <button type="button" [class.sel]="tile.key === v.current()" [attr.aria-pressed]="tile.key === v.current()"
                  (click)="v.take(tile.look)" [attr.aria-label]="t('Variant {n}', { n: k + 1 })">
            <app-leds [layout]="s.layout" [frames]="tile.frames" [fps]="s.fps" [width]="220" [radius]="2.6" />
          </button>
        }
      </div>
    }`,
  styles: `
    :host { display: block; padding: 0 12px 12px; }
    :host.sheet { padding: 0; }
    .top { position: sticky; top: var(--bar); z-index: 2; background: var(--mat-sys-surface); }
    :host.sheet .top { top: -8px; margin-top: -8px; background: var(--mat-sys-surface-container-low); }
    .head { display: flex; align-items: center; min-height: 48px; }
    .title { flex: 1; min-width: 0; font: var(--mat-sys-title-medium); }
    mat-button-toggle-group { display: flex; }
    mat-button-toggle { flex: 1; }
    // as tall as the longest of the three texts is on a phone, so the tiles do not jump
    .what { margin: 4px 0; min-height: 2lh; font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .locks { display: flex; align-items: center; gap: 8px; }
    .keep { flex: none; font: var(--mat-sys-label-large); }
    mat-chip-listbox { min-width: 0; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
    .actions button { flex: 1; }
    .history { display: flex; align-items: center; justify-content: space-between; min-height: 40px; }
    .sets { display: flex; align-items: center; font: var(--mat-sys-label-large); }
    mat-progress-bar.idle { visibility: hidden; }
    app-leds { --leds-max: 16vh; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding-top: 4px; }
    .grid button { min-width: 0; padding: 4px; border: 2px solid transparent; border-radius: var(--mat-sys-corner-medium); background: none; cursor: pointer; }
    .grid button.sel { border-color: var(--mat-sys-primary); }`,
})
export class Variations {
  protected store = inject(Store);
  protected v = inject(Variants);
  protected sheet = inject(MatBottomSheetRef, { optional: true });
  protected readonly t = t;
  protected readonly levels = LEVELS;
  protected readonly what = computed(() => LEVELS.find(l => l.id === this.v.level())!.what);
  protected readonly locks = computed(() => {
    const layers = this.store.item()?.layers ?? [], types = this.store.data()!.types;
    return [{ id: 'colors', name: t('Colours') }, { id: 'speed', name: t('Speed') },
      ...layers.map((l, k) => ({ id: l.id, name: layers.length > 1 ? `${k + 1}. ${t(types[l.type].title)}` : t(types[l.type].title) }))];
  });

  protected lock(ids: string[]) { this.v.locks.set(new Set(ids)); }
}
