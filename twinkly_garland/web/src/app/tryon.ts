// Try-on: the effect of the editor plays on garlands and nothing from outside switches them meanwhile. The add-on ends
// it by itself without a heartbeat; the editor ends it when it is left.
import { Injectable, computed, inject, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Item, api } from './api';
import { t, tServer } from './i18n';

const BEAT_MS = 5000;  // the add-on waits 120 s, so a hidden tab with slowed timers keeps its try-on

interface Started { id: string; devices: { device: string; tryon?: boolean; error?: string }[] }

@Injectable({ providedIn: 'root' })
export class TryOn {
  private snack = inject(MatSnackBar);

  /** The garlands held now; none: try-on is off. */
  readonly held = signal<readonly string[]>([]);
  readonly on = computed(() => this.held().length > 0);
  readonly busy = signal(false);

  private id: string | null = null;
  private turn = 0;  // grows when try-on is started or ended: an older answer is out of date
  private item: Item | null = null;
  private edited = false;
  private pumping = false;
  private readonly hand = new Map<string, number>();  // sensor values set by hand in the preview
  private readonly values = new Map<string, number | null>();  // of them, to be sent
  private readonly kicks = new Set<string>();
  private timer?: ReturnType<typeof setTimeout>;
  private beats?: ReturnType<typeof setInterval>;
  private awake?: WakeLockSentinel;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      void this.beat();  // the phone slept: the add-on may have ended it
      void this.keepAwake();
    });
  }

  /** Start, or take other garlands. */
  async start(devices: string[], item: Item) {
    const turn = ++this.turn;
    this.item = item;
    this.busy.set(true);
    let r: Started;
    try {
      r = await api<Started>('tryon/start', { devices, item: this.item });
    } catch (e) {
      if (turn !== this.turn) return;
      this.busy.set(false);
      this.say(tServer((e as Error).message));
      void this.beat();  // the one that ran may be gone with it
      return;
    }
    if (turn !== this.turn) { this.send(r.id); return; }  // the editor was left meanwhile
    this.busy.set(false);
    this.id = r.id;
    this.held.set(r.devices.filter(d => d.tryon).map(d => d.device));
    const failed = r.devices.filter(d => d.error).map(d => `${d.device}: ${tServer(d.error!)}`);
    if (failed.length) this.say(failed.join(' · '));
    clearInterval(this.beats);
    this.beats = setInterval(() => void this.beat(), BEAT_MS);
    void this.keepAwake();
    // what was edited or set by hand while it started
    this.edited = true;
    for (const [name, v] of this.hand) this.values.set(name, v);
    void this.pump();
  }

  stop() {
    const id = this.id;
    this.off();
    if (id) this.send(id);
  }

  /** The effect of the editor changed. */
  change(item: Item) {
    this.item = item;
    if (!this.id) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.edited = true; void this.pump(); }, 250);
  }

  manual(name: string, body: { value?: number | null; kick?: boolean }) {
    if (body.value === null) this.hand.delete(name); else if (body.value !== undefined) this.hand.set(name, body.value);
    if (!this.id) return;
    if (body.kick) this.kicks.add(name);
    if (body.value !== undefined) this.values.set(name, body.value);
    void this.pump();
  }

  /** The preview starts over, without the values set by hand. */
  resetHand() {
    for (const name of [...this.hand.keys()]) this.manual(name, { value: null });
  }

  /** One request after another, always with the latest state. */
  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    while (this.id && (this.edited || this.values.size || this.kicks.size)) {
      const id = this.id;
      try {
        if (this.edited) {
          this.edited = false;
          await api(`tryon/${id}/update`, this.item);
        } else if (this.values.size) {
          const [name, value] = this.values.entries().next().value!;
          this.values.delete(name);
          await api(`tryon/${id}/manual`, { name, value });
        } else {
          const name = this.kicks.values().next().value!;
          this.kicks.delete(name);
          await api(`tryon/${id}/manual`, { name, kick: true });
        }
      } catch (e) {
        const msg = (e as Error).message;
        if (id !== this.id || this.busy() || /unknown input/.test(msg)) continue;  // no garland uses this sensor
        if (/has ended/.test(msg)) this.ended(); else this.say(tServer(msg));
      }
    }
    this.pumping = false;
  }

  private async beat() {
    const id = this.id, turn = this.turn;
    if (!id || this.busy()) return;
    try {
      const r = await api<{ devices: string[] }>(`tryon/${id}/heartbeat`, undefined, 'POST');
      if (turn === this.turn) this.held.set(r.devices);
    } catch (e) {
      // no connection is not the end: the add-on says so itself when it answers again
      if (turn === this.turn && /has ended/.test((e as Error).message)) this.ended();
    }
  }

  private ended() {
    this.off();
    this.say(t('Try-on has ended: the garlands are back to what they did.'));
  }

  private off() {
    this.turn++;
    this.id = null;
    this.held.set([]);
    this.busy.set(false);
    this.edited = false;
    this.values.clear();
    this.kicks.clear();
    clearTimeout(this.timer);
    clearInterval(this.beats);
    void this.awake?.release().catch(() => {});
    this.awake = undefined;
  }

  /** The request outlives a page that is being closed. */
  private send(id: string) {
    void fetch(`api/tryon/${id}/stop`, { method: 'POST', keepalive: true }).catch(() => {});
  }

  /** The screen stays on, where the browser allows it (not over plain http). */
  private async keepAwake() {
    if (!this.id || document.hidden || (this.awake && !this.awake.released)) return;
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (this.id) this.awake = lock; else await lock?.release();
    } catch { /* refused, e.g. the battery is low */ }
  }

  private say(msg: string) { this.snack.open(msg, t('Close'), { duration: 8000 }); }
}
