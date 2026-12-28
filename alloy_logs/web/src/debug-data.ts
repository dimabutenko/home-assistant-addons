// The recording as the backend has it, polled while the page is visible, and the step messages of the lines that are
// asked for. Real log lines: they stay in the memory of the page.
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import type { StageData } from './model/api.ts';
import { mergeEntries } from './model/debug.ts';
import type { BlockView, Condition, DebugPath, Entry, Message, RecordState, RuleStep, StageView } from './model/debug.ts';

const RECORDING = 1000;
const IDLE = 5000;

const json = (method: string, body: unknown): RequestInit =>
  ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

@Injectable()
export class DebugData {
  /** Without the entries, the stages, the blocks and the path, which are kept beside it. */
  readonly state = signal<Omit<RecordState, 'entries' | 'stages' | 'path' | keyof BlockView> | undefined>(undefined);
  /** As the files had it at Record. */
  readonly path = signal<DebugPath | undefined>(undefined);
  /** Oldest first. */
  readonly entries = signal<Entry[]>([]);
  /** The copy taken at Record. */
  readonly stages = signal<StageData[]>([]);
  /** The places of blocks among them. */
  readonly blocks = signal<BlockView>({});
  /** The expanded stages of a component with blocks which is not recorded. */
  readonly preview = signal<(StageView & { component: string }) | undefined>(undefined);
  /** By entry id. */
  readonly messages = signal<ReadonlyMap<number, Message[]>>(new Map());
  /** By entry id, of the lines with a message of a source. */
  readonly rules = signal<ReadonlyMap<number, RuleStep[]>>(new Map());
  /** Why the last poll failed. */
  readonly failure = signal('');
  /** Why the last Record, Stop or Clear failed. */
  readonly refused = signal('');
  readonly busy = signal(false);

  private queue: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly loading = new Set<number>();
  private closed = false;

  constructor() {
    const visible = () => {
      if (!document.hidden) this.poll();
    };
    document.addEventListener('visibilitychange', visible);
    inject(DestroyRef).onDestroy(() => {
      this.closed = true;
      clearTimeout(this.timer);
      document.removeEventListener('visibilitychange', visible);
    });
    this.poll();
  }

  record(component: string, breakpoint?: Condition) {
    return this.command('api/debug/recording', json('POST', { component, breakpoint }));
  }

  /** Sets or arms again; null removes. */
  setBreakpoint(breakpoint: Condition | null) {
    return this.command('api/debug/breakpoint', json('PUT', { breakpoint }));
  }

  stop() {
    return this.command('api/debug/recording', { method: 'DELETE' });
  }

  clear() {
    return this.command('api/debug/lines', { method: 'DELETE' });
  }

  /** Reads the expanded stages of a component; without them the page shows those of the files. */
  expand(component: string) {
    fetch(`api/debug/stages?component=${encodeURIComponent(component)}`)
      .then(async (response) => {
        const view = response.ok ? ((await response.json()) as StageView) : undefined;
        this.preview.set(view && { ...view, component });
      })
      .catch(() => this.preview.set(undefined));
  }

  /** Reads the messages of the entries which have more of them than were read, or got one of a source. */
  load(ids: readonly number[]) {
    for (const id of ids) {
      const entry = this.entries().find((e) => e.id === id);
      if (!entry || this.loading.has(id)) continue;
      const read = this.messages().get(id);
      if (read && read.length >= entry.steps && (!entry.source || this.rules().has(id))) continue;
      this.loading.add(id);
      const recording = this.state()?.recording;
      fetch(`api/debug/lines/${id}`)
        .then(async (response) => {
          // 404: the line left the memory, the next poll says so.
          if (!response.ok) return;
          const { messages, rules } = (await response.json()) as { messages: Message[]; rules?: RuleStep[] };
          if (this.state()?.recording !== recording) return;
          // Also without rules, so that a line of a source is not asked for again.
          if (entry.source) this.rules.update((all) => new Map(all).set(id, rules ?? []));
          this.messages.update((all) => new Map(all).set(id, messages));
        })
        .catch(() => undefined)
        .finally(() => this.loading.delete(id));
    }
  }

  /** One request at a time: an older answer must not follow a newer one. */
  private enqueue(work: () => Promise<void>): Promise<void> {
    const next = this.queue.then(work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private command(url: string, init: RequestInit) {
    this.busy.set(true);
    this.refused.set('');
    return this.enqueue(async () => {
      const response = await fetch(url, init);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
      this.apply(body as RecordState, true);
    })
      .catch((e: Error) => this.refused.set(e.message))
      .finally(() => {
        this.busy.set(false);
        this.poll();
      });
  }

  private poll() {
    clearTimeout(this.timer);
    if (this.closed) return;
    this.enqueue(async () => {
      // The first one also in a tab which is opened in the background.
      if (document.hidden && this.state()) return;
      await this.read(this.state()?.seq ?? 0);
      this.failure.set('');
    })
      .catch((e: Error) => this.failure.set(e.message))
      .finally(() => {
        clearTimeout(this.timer);
        if (!this.closed) this.timer = setTimeout(() => this.poll(), this.state()?.running ? RECORDING : IDLE);
      });
  }

  private async read(after: number): Promise<void> {
    const response = await fetch(`api/debug/recording?after=${after}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const state = (await response.json()) as RecordState;
    // Another recording, from another tab or after a restart: only a full answer has its stages and lines.
    if (after && state.recording !== this.state()?.recording) return this.read(0);
    this.apply(state, !after);
  }

  private apply({ entries, stages, path, blocks, edit, ...state }: RecordState, full: boolean) {
    const other = state.recording !== this.state()?.recording;
    if (full) {
      this.entries.set(entries);
      this.stages.set(stages ?? []);
      this.path.set(path);
      this.blocks.set({ blocks, edit });
    } else {
      const hit = state.breakpoint?.hit?.id;
      if (entries.length || this.entries().some((e) => e.id < state.oldest && e.id !== hit)) {
        this.entries.set(mergeEntries(this.entries(), entries, state.oldest, hit));
      }
    }
    const ids = new Set(this.entries().map((e) => e.id));
    for (const read of [this.messages, this.rules] as WritableSignal<ReadonlyMap<number, unknown>>[]) {
      const kept = [...read()].filter(([id]) => !other && ids.has(id));
      if (kept.length !== read().size) read.set(new Map(kept));
    }
    this.state.set(state);
  }
}
