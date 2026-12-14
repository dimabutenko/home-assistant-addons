// Six random variations of the effect: a card above the settings, so the preview shows the one tapped.
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { Clips, Item, api, bytes } from './api';
import { Help } from './help';
import { t } from './i18n';
import { Leds } from './leds';
import { Store } from './store';

interface Variation { item: Item; frames: Uint8Array[]; key: string }

@Component({
  selector: 'app-variations',
  imports: [MatButtonModule, MatCardModule, MatIconModule, Help, Leds],
  template: `
    @if (list().length) {
      <mat-card appearance="outlined" class="group">
        <mat-card-content>
          <div class="group-title">
            <span class="grow">{{ t('6 random variations') }}</span>
            <app-help keys="variations" title="6 random variations" />
            <button matIconButton type="button" (click)="make()" [attr.aria-label]="t('Again')"><mat-icon>refresh</mat-icon></button>
            <button matIconButton type="button" (click)="list.set([])" [attr.aria-label]="t('Close')"><mat-icon>close</mat-icon></button>
          </div>
          <div class="grid">
            @for (v of list(); track v.key; let n = $index) {
              <button type="button" [class.sel]="v.key === current()" (click)="take(v)" [attr.aria-label]="n + 1">
                <app-leds [layout]="layout()" [frames]="v.frames" [fps]="fps()" [width]="220" [radius]="1.7" />
              </button>
            }
          </div>
        </mat-card-content>
      </mat-card>
    }`,
  styles: `
    app-leds { --leds-max: 16vh; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .grid button { padding: 4px; border: 2px solid transparent; border-radius: var(--mat-sys-corner-medium); background: none; cursor: pointer; }
    .grid button.sel { border-color: var(--mat-sys-primary); }`,
})
export class Variations {
  protected store = inject(Store);
  protected readonly t = t;
  readonly list = linkedSignal<string | null, Variation[]>({ source: () => this.store.orig(), computation: () => [] });
  readonly layout = signal<[number, number][]>([]);
  readonly fps = signal(12);
  readonly current = computed(() => JSON.stringify([this.store.item()!.layers, this.store.item()!.colors]));

  async make() {
    try {
      const { items } = await api<{ items: Item[] }>('wizard/variations', { item: this.store.item(), device: this.store.device() });
      const r = await api<Clips>('wizard/clips', { device: this.store.device(), items });
      this.layout.set(r.layout);
      this.fps.set(r.fps);
      this.list.set(items.map((item, k) => ({ item, frames: r.clips[k].map(bytes), key: JSON.stringify([item.layers, item.colors]) })));
      scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { this.store.fail(e); }
  }

  take(v: Variation) {
    this.store.change(i => { i.layers = structuredClone(v.item.layers); i.colors = structuredClone(v.item.colors); });
  }
}
