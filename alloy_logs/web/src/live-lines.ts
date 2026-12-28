// The lines that enter a loki.process, read from its live debugging only while it is asked to. They stay in the
// component that owns this object.
import { DestroyRef, inject, signal } from '@angular/core';
import { MAX_CAPTURED, readStream } from './model/capture.ts';
import { INPUTS } from './model/controls.ts';

const LIMIT = 5 * 60_000;
const PAUSE = 2000;

/** Made in a field initializer of a component: the stream closes with it. */
export class LiveLines {
  readonly lines = signal<string[]>([]);
  readonly reading = signal(false);
  readonly failure = signal('');
  readonly asked = signal(false);
  private running: AbortController | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  stop() {
    this.running?.abort();
    this.reading.set(false);
  }

  /** Stops and forgets what was read. */
  clear() {
    this.stop();
    this.asked.set(false);
    this.failure.set('');
    this.lines.set([]);
  }

  read(id: string) {
    this.clear();
    const control = new AbortController();
    this.running = control;
    this.asked.set(true);
    this.reading.set(true);
    const timer = setTimeout(() => control.abort(), LIMIT);
    control.signal.addEventListener('abort', () => {
      clearTimeout(timer);
      if (this.running === control) this.reading.set(false);
    });
    this.follow(id, control.signal).catch((e: Error) => {
      if (control.signal.aborted) return;
      this.failure.set(/live debugging.*disabled/i.test(e.message) ? INPUTS.sampleOff : `The log cannot be read: ${e.message}`);
      this.stop();
    });
  }

  private async follow(id: string, signal: AbortSignal) {
    // A stream without entries is cut by the proxy after a while: open it again.
    while (!signal.aborted) {
      const response = await fetch(`../api/v0/web/debug/${id}?sampleProb=1&heartbeat=1`, { signal });
      if (!response.ok || !response.body) throw new Error((await response.text()).trim() || `HTTP ${response.status}`);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        if (done || signal.aborted) break;
        const { entries, rest } = readStream(buffer + value);
        buffer = rest;
        if (entries.length) this.lines.update((all) => [...all, ...entries.map((e) => e.line)].slice(0, MAX_CAPTURED));
        if (this.lines().length >= MAX_CAPTURED) this.stop();
      }
      if (!signal.aborted) await new Promise((resolve) => setTimeout(resolve, PAUSE));
    }
  }
}
