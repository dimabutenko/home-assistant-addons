// The garlands: what each one does now, the live picture of a streaming one and its settings.
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSliderModule } from '@angular/material/slider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { Status, api, bytes } from './api';
import { Fine } from './fine';
import { Help } from './help';
import { n, t, tServer } from './i18n';
import { Leds } from './leds';
import { clearClips, openEffect } from './library';
import { Store } from './store';

const SHAPES: [string, string][] = [['wall', n('wall / window')], ['tree', n('tree (cone)')]];

interface Settings { live_fps?: number; shape?: string; shade?: number; aspect?: number | null }

@Component({
  selector: 'app-garlands',
  imports: [Fine, Help, Leds, MatButtonModule, MatCardModule, MatDividerModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatProgressSpinnerModule, MatSelectModule, MatSliderModule, MatTooltipModule],
  templateUrl: './garlands.html',
  styleUrl: './garlands.scss',
})
export class Garlands {
  protected store = inject(Store);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  protected readonly t = t;
  protected readonly tServer = tServer;
  protected readonly shapes = SHAPES;
  protected readonly round = Math.round;

  /** [x, y] of the LEDs of every streaming garland, as it hangs. */
  private readonly layouts = signal<ReadonlyMap<string, [number, number][]>>(new Map());
  private readonly asked = new Set<string>();
  /** What was sent last to every streaming garland. */
  private readonly frames = signal<ReadonlyMap<string, Uint8Array[]>>(new Map());

  protected readonly cards = computed(() => this.store.status().map(d => {
    const layout = d.live ? this.layouts().get(d.name) : undefined;
    return { d, layout, frames: layout ? this.frames().get(d.name) ?? [new Uint8Array(3 * layout.length)] : [] };
  }));

  /** Seconds one effect flows into the next one; null until the add-on has said. */
  protected readonly crossfade = signal<number | null>(null);

  private gone = false;
  private frameTimer?: ReturnType<typeof setTimeout>;
  private refreshed = 0;

  constructor() {
    void this.store.loadStatus();
    api<{ crossfade: number }>('settings').then(s => this.crossfade.set(s.crossfade), e => this.store.fail(e));
    const timer = setInterval(() => { if (!document.hidden) void this.store.loadStatus(false); }, 45000);
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      clearInterval(timer);
      clearTimeout(this.frameTimer);
    });
    effect(() => {
      const playing = this.store.status().filter(d => d.live), known = this.layouts();
      untracked(() => playing.filter(d => !known.has(d.name)).forEach(d => void this.loadLayout(d.name)));
    });
    void this.poll();
  }

  private async loadLayout(name: string) {
    if (this.asked.has(name)) return;
    this.asked.add(name);
    try {
      const layout = await api<[number, number][]>(`devices/${encodeURIComponent(name)}/view`);
      this.layouts.update(m => new Map(m).set(name, layout));
    } catch (e) { this.store.say(`${name}: ${tServer((e as Error).message)}`, 8000); }
    this.asked.delete(name);
  }

  private async poll() {
    let wait = 60;
    try {
      if (!document.hidden) {
        const frames = await api<Record<string, { scene: string; frame: string }>>('live/frames');
        if (this.gone) return;
        if (!Object.keys(frames).length) wait = 1000;  // nothing plays: look now and then
        this.frames.set(new Map(Object.entries(frames).map(([name, f]) => [name, [bytes(f.frame)]])));
        // a stream started, ended or changed its effect (a new round): the cards follow
        const changed = this.store.status().some(d => d.live?.scene !== frames[d.name]?.scene);
        if (changed && Date.now() - this.refreshed > 3000) {
          this.refreshed = Date.now();
          await this.store.loadStatus();
        }
      }
    } catch { wait = 3000; }
    if (!this.gone) this.frameTimer = setTimeout(() => void this.poll(), wait);
  }

  protected refresh() { void this.store.loadStatus(); }

  protected async edit(name: string) {
    await this.store.refresh();
    const item = this.store.data()!.items.find(i => i.name === name);
    if (!item) { this.store.say(t('"{name}" does not exist any more.', { name })); return; }
    await openEffect(this.store, this.dialog, this.router, item);
  }

  protected async stop(name: string) {
    try {
      await api('live/stop', { devices: [name] });
      this.store.say(t('Live effect stopped.'));
    } catch (e) { this.store.fail(e); }
    void this.store.loadStatus();
  }

  protected async setCrossfade(value: string) {
    const seconds = Number(value);
    try {
      await api('settings', { crossfade: seconds }, 'PUT');
    } catch (e) {
      this.store.say(t('Not saved: {error}', { error: tServer((e as Error).message) }), 8000);
      return;
    }
    this.crossfade.set(seconds);
    this.store.say(seconds ? t('One effect now flows into the next one in {n} s.', { n: seconds }) : t('Effects now change at once.'));
  }

  private async put(name: string, settings: Settings, done: string) {
    try {
      await api(`devices/${encodeURIComponent(name)}/settings`, settings, 'PUT');
    } catch (e) {
      this.store.say(t('Not saved: {error}', { error: tServer((e as Error).message) }), 8000);
      return;
    }
    this.store.say(done);
    this.store.status.update(list => list.map(d => d.name === name ? { ...d, ...settings } as Status : d));
    // the layout, shape or colours changed: every picture is drawn again
    if (settings.live_fps === undefined) {
      clearClips();
      this.layouts.set(new Map());
      await this.store.refresh();
    }
    void this.store.loadStatus();
  }

  protected setFps(name: string, value: string) {
    const v = Number(value);
    void this.put(name, { live_fps: v }, t('Live effects on {name}: {n} frames a second.', { name, n: v }));
  }

  protected setShape(name: string, shape: string) {
    void this.put(name, { shape }, shape === 'tree'
      ? t('Set as a tree: effects can use the mapping "from the tip" (choose it in the effect editor). Enter the width at the base and the height below.')
      : t('Set as a wall.'));
  }

  protected setShade(name: string, value: string) {
    void this.put(name, { shade: Number(value) / 100 }, t('Back dimming saved. A running effect takes it when it is started again.'));
  }

  protected setSize(name: string, width: string, height: string) {
    const w = Number(width), h = Number(height), aspect = w > 0 && h > 0 ? w / h : null;
    void this.put(name, { aspect }, aspect ? t('Proportions saved ({ratio} : 1).', { ratio: aspect.toFixed(2) }) : t('Proportions reset.'));
  }
}
