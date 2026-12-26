// The parsed files (our backend), the component health and the counters (Alloy, both optional), read again every few
// seconds while the page is visible. URLs are relative to /pipeline/.
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { PipelineData } from '../../ui/src/model/api.ts';
import { parseMetrics, parseReasons } from '../../ui/src/model/metrics.ts';
import type { Sample } from '../../ui/src/model/metrics.ts';
import { Wiring } from '../../ui/src/model/wiring.ts';

const PERIOD = 5000;

async function get(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

@Injectable({ providedIn: 'root' })
export class Data {
  readonly pipeline = signal<PipelineData | undefined>(undefined);
  /** Why the files could not be read the last time; what was read before stays. */
  readonly error = signal('');
  /** What can be connected to what. */
  readonly wiring = computed(() => new Wiring(this.pipeline()?.files ?? []));
  /** By component id. */
  readonly health = signal<Record<string, string>>({});
  /** The last two samples of the counters. */
  readonly samples = signal<{ before?: Sample; now?: Sample }>({});

  constructor() {
    this.load();
    const timer = setInterval(() => this.load(), PERIOD);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** Resolves when the files are read, or could not be. */
  load(): Promise<void> {
    // The first load also happens in a tab that is opened in the background.
    if (document.hidden && this.pipeline()) return Promise.resolve();
    const files = get('api/pipeline').then((r) => r.json())
      .then((data: PipelineData) => {
        this.pipeline.set(data);
        this.error.set('');
      })
      .catch((e: Error) => this.error.set(e.message));
    get('../api/v0/web/components').then((r) => r.json())
      .then((list: { localID: string; health: { state: string } }[]) =>
        this.health.set(Object.fromEntries(list.map((c) => [c.localID, c.health.state]))))
      .catch(() => this.health.set({}));
    get('../metrics').then((r) => r.text())
      .then((text) => this.samples.update((s) => ({ before: s.now, now: { time: Date.now(), counters: parseMetrics(text), reasons: parseReasons(text) } })))
      // Without counters the cards show no numbers.
      .catch(() => this.samples.set({}));
    return files;
  }
}
