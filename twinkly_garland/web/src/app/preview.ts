// The panel under the live preview: placement / name / garland / other actions, Delete apart.
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Clips, Item, api, bytes } from './api';
import { confirm } from './confirm';
import { Help } from './help';
import { t } from './i18n';
import { Leds } from './leds';
import { Store } from './store';

interface Variation { item: Item; frames: Uint8Array[]; key: string }

@Component({
  selector: 'app-preview',
  imports: [MatButtonModule, MatButtonToggleModule, MatCardModule, MatDividerModule, MatFormFieldModule, MatIconModule,
    MatInputModule, Help, Leds],
  templateUrl: './preview.html',
  styles: `
    mat-divider { margin-top: 12px; }
    mat-button-toggle-group { max-width: 100%; margin-bottom: 8px; }
    .variations { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
    .variations button { padding: 4px; border: 2px solid transparent; border-radius: var(--mat-sys-corner-medium); background: none; cursor: pointer; }
    .variations button.sel { border-color: var(--mat-sys-primary); }`,
})
export class Preview {
  protected store = inject(Store);
  private dialog = inject(MatDialog);
  protected readonly t = t;
  protected readonly shapes = ['any', 'wall', 'tree'];

  readonly item = computed(() => this.store.item()!);
  readonly frames = computed(() => [this.store.frame()]);
  readonly variations = linkedSignal<string | null, Variation[]>({ source: () => this.store.orig(), computation: () => [] });
  readonly clipLayout = signal<[number, number][]>([]);
  readonly clipFps = signal(12);
  readonly current = computed(() => JSON.stringify([this.item().layers, this.item().colors]));

  setShape(v: string) { this.store.change(i => { i.shape = v; }, false); }
  setName(v: string) { this.store.change(i => { i.name = v; }, false); }

  async makeVariations() {
    try {
      const { items } = await api<{ items: Item[] }>('wizard/variations', this.item());
      const r = await api<Clips>('wizard/clips', { device: this.store.device(), items });
      this.clipLayout.set(r.layout);
      this.clipFps.set(r.fps);
      this.variations.set(items.map((item, k) => ({ item, frames: r.clips[k].map(bytes), key: JSON.stringify([item.layers, item.colors]) })));
    } catch (e) { this.store.fail(e); }
  }

  take(v: Variation) {
    this.store.change(i => { i.layers = structuredClone(v.item.layers); i.colors = structuredClone(v.item.colors); });
  }

  async remove() {
    if (await confirm(this.dialog, t('Delete "{name}"?', { name: this.store.orig() }), t('Delete'))) await this.store.remove();
  }
}
