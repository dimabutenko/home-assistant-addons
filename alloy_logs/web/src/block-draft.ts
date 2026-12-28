// The changes of one definition of a reusable block that are not saved. Every change is a new text, which the backend
// parses (POST api/block); nothing is written here.
import { computed, inject, Injectable, signal } from '@angular/core';
import type { BlockData } from './model/api.ts';
import { normalized } from './model/definition.ts';
import { Data } from './data.ts';

interface Draft {
  /** The definition as it was when the changes began: its hash belongs to the text that is changed. */
  base: BlockData;
  /** Never empty. */
  history: { block: BlockData; version: number }[];
}

@Injectable({ providedIn: 'root' })
export class BlockDraft {
  private readonly data = inject(Data);
  private readonly draft = signal<Draft | undefined>(undefined);
  private versions = 0;
  /** A change is being parsed. */
  readonly busy = signal(false);
  /** The definition with changes, `blocks/<id>.stages`. */
  readonly changed = computed(() => this.draft()?.base.name);

  private saved(name: string) {
    return this.data.pipeline()?.blocks?.find((b) => b.name === name);
  }

  /** The definition as the page shows it. */
  current(name: string): BlockData | undefined {
    const draft = this.draft();
    return draft?.base.name === name ? draft.history.at(-1)!.block : this.saved(name);
  }

  /** Tells the versions of `current` apart. */
  version(name: string): string {
    const draft = this.draft();
    return draft?.base.name === name ? `draft:${draft.history.at(-1)!.version}` : this.saved(name)?.hash ?? '';
  }

  /** The definition as it was when the changes began. */
  base(name: string): BlockData | undefined {
    const draft = this.draft();
    return draft?.base.name === name ? draft.base : this.saved(name);
  }

  /** false: another definition has changes. */
  free(name: string): boolean {
    return !this.draft() || this.changed() === name;
  }

  /** The new text of a definition; returns why it is not taken. */
  async apply(name: string, text: string): Promise<string | undefined> {
    const base = this.base(name);
    if (!base || !this.free(name)) return 'Save or discard the changes of the other block first.';
    const content = normalized(text);
    if (content === this.current(name)!.source) return undefined;
    this.busy.set(true);
    try {
      const response = await fetch('api/block', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: [{ name, content }] }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return body.error ?? `HTTP ${response.status}`;
      const block = body as BlockData;
      // The parser could not read it at all.
      if (block.error?.startsWith('cannot expand')) return block.error;
      const history = this.draft()?.history ?? [{ block: base, version: ++this.versions }];
      // The text of before the changes leaves nothing pending.
      this.draft.set(content === base.source ? undefined : { base, history: [...history, { block, version: ++this.versions }] });
      return undefined;
    } catch (e) {
      return (e as Error).message;
    } finally {
      this.busy.set(false);
    }
  }

  undo() {
    this.draft.update((d) => (d && d.history.length > 2 ? { ...d, history: d.history.slice(0, -1) } : undefined));
  }

  discard() {
    this.draft.set(undefined);
  }
}
