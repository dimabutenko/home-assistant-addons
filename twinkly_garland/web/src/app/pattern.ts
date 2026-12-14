// The pattern of one layer: the chosen one, or the moving pictures of all of them; moving and removing the layer.
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Clips, Item, api, unpackClip } from './api';
import { Help } from './help';
import { t } from './i18n';
import { Leds } from './leds';
import { Store } from './store';

interface Clip { layout: [number, number][]; fps: number; frames: Uint8Array[] }
const clips = new Map<string, Clip>();  // kept while the page is open

@Component({
  selector: 'app-pattern',
  imports: [Help, Leds, MatButtonModule, MatCardModule, MatIconModule, MatTooltipModule],
  template: `
    <mat-card appearance="outlined" class="group">
      <mat-card-content>
        <div class="group-title">
          <span class="grow">{{ t('Pattern') }}</span>
          <app-help keys="layers" title="Layers" />
          @if (index() > 0) {
            <button matIconButton type="button" (click)="store.lowerLayer(index())" [attr.aria-label]="t('Move lower')"
                    [matTooltip]="t('Move lower')"><mat-icon>arrow_downward</mat-icon></button>
          }
          @if (store.item()!.layers.length > 1) {
            <button matIconButton type="button" (click)="store.removeLayer(layer().id)" [attr.aria-label]="t('Remove layer')"
                    [matTooltip]="t('Remove layer')"><mat-icon>delete</mat-icon></button>
          }
        </div>
        <div class="grid" [class.one]="!picking()">
          @for (c of cards(); track c.kind) {
            <button type="button" class="pattern" [class.sel]="picking() && c.kind === layer().type" (click)="tap(c.kind)">
              @if (c.clip; as clip) { <app-leds [layout]="clip.layout" [frames]="clip.frames" [fps]="clip.fps" [width]="220" [radius]="1.7" /> }
              <span>{{ c.title }}</span>
            </button>
          }
          @if (!picking()) {
            <button matButton="outlined" type="button" (click)="store.pickPattern(layer().id, true)">{{ t('Change pattern') }}</button>
          }
        </div>
      </mat-card-content>
    </mat-card>`,
  styles: `
    :host { display: block; }
    app-leds { --leds-max: 14vh; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; align-items: center; }
    .grid.one { grid-template-columns: minmax(0, 160px) auto; justify-content: start; }
    .pattern { display: flex; flex-direction: column; justify-content: flex-end; gap: 4px; align-self: stretch; min-width: 0;
      padding: 4px; border: 2px solid transparent; border-radius: var(--mat-sys-corner-medium); background: none; color: inherit;
      font: var(--mat-sys-label-large); cursor: pointer; }
    .pattern.sel { border-color: var(--mat-sys-primary); }`,
})
export class Pattern {
  protected store = inject(Store);
  protected readonly t = t;
  readonly index = input.required<number>();
  readonly layer = computed(() => this.store.item()!.layers[this.index()]);
  readonly picking = computed(() => this.store.picking().has(this.layer().id));
  private readonly loaded = signal(0);  // pictures arrived

  private readonly kinds = computed(() => this.picking() ? Object.keys(this.store.data()!.types) : [this.layer().type]);
  /** What the pictures depend on: the garland, the patterns shown, the tree mapping and the colours of the layer. */
  private readonly wanted = computed(() => JSON.stringify([this.store.device(), this.kinds(), this.layer().mapping,
    this.layer().palette || this.store.item()!.colors.palettes[0]]));

  readonly cards = computed(() => {
    this.loaded();
    const [device, kinds, mapping, palette] = JSON.parse(this.wanted());
    return (kinds as string[]).map(kind => ({ kind, title: t(this.store.data()!.types[kind].title),
      clip: clips.get(JSON.stringify([device, kind, mapping, palette])) }));
  });

  constructor() {
    effect(() => {
      const wanted = this.wanted();
      untracked(() => void this.fetch(wanted));
    });
  }

  private async fetch(wanted: string) {
    const [device, kinds, mapping, palette] = JSON.parse(wanted);
    if (!device) return;
    const key = (kind: string) => JSON.stringify([device, kind, mapping, palette]);
    const todo = (kinds as string[]).filter(k => !clips.has(key(k)));
    for (let from = 0; from < todo.length; from += 12) {
      const part = todo.slice(from, from + 12);
      const items: Item[] = part.map(kind => {
        const sample = this.store.template(kind);
        sample.layers[0].mapping = mapping;
        sample.colors.palettes = [palette];
        return sample;
      });
      try {
        const r = await api<Clips>('wizard/clips', { device, items });
        const unpacked = await Promise.all(r.clips.map(c => unpackClip(c, r.layout.length)));
        part.forEach((kind, k) => clips.set(key(kind), { layout: r.layout, fps: r.fps, frames: unpacked[k] }));
      } catch (e) { this.store.fail(e); return; }
      this.loaded.update(v => v + 1);
    }
    while (clips.size > 240) clips.delete(clips.keys().next().value!);
  }

  tap(kind: string) {
    if (this.picking()) this.store.setPattern(this.layer().id, kind);
    else this.store.pickPattern(this.layer().id, true);
  }
}
