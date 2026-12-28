// The changes of the child blocks of one component (the stages of a loki.process, later the rules) that are not saved yet,
// and the chain of the component whose page is shown. The bytes come from model/chain.ts.
import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import type { FileData, StageData } from './model/api.ts';
import type { FileChange } from './model/change.ts';
import { openChain } from './model/chain.ts';
import type { Chain, Item, Place, Result } from './model/chain.ts';
import { createComponent } from './model/component.ts';
import type { ComponentBlock } from './model/component.ts';
import { asFile, fromFile, isDefinition } from './model/definition.ts';
import type { Added } from './model/draft.ts';
import { definitionOf } from './model/stage.ts';
import { components } from './model/graph.ts';
import { BlockDraft } from './block-draft.ts';
import { Data } from './data.ts';
import { Unsaved } from './unsaved.ts';

interface Pending {
  componentId: string;
  /** The file as it was when the changes began: its hash must belong to the text that is changed. */
  file: FileData;
  chain: Chain;
  /** Never empty. */
  history: Item[][];
}

interface Opened {
  file: FileData;
  block: ComponentBlock;
}

@Injectable({ providedIn: 'root' })
export class Editor {
  private readonly data = inject(Data);
  private readonly unsaved = inject(Unsaved);
  private readonly draft = inject(BlockDraft);
  /** The component whose page is shown, or the definition of a reusable block, `blocks/<id>.stages`. */
  readonly componentId = signal<string | undefined>(undefined);
  /** true: the page of a definition is shown; its changes are a new text of the definition. */
  readonly drafting = computed(() => isDefinition(this.componentId() ?? ''));
  private readonly pending = signal<Pending | undefined>(undefined);

  private readonly found = computed<Opened | undefined>(() => {
    const id = this.componentId() ?? '';
    if (isDefinition(id)) {
      const definition = this.draft.current(id);
      if (!definition) return undefined;
      const file = asFile(definition, this.draft.version(id));
      return { file, block: createComponent(file.components[0]) };
    }
    for (const file of this.data.pipeline()?.files ?? []) {
      const component = components({ files: [file] }).find((c) => c.id === this.componentId());
      if (component) return { file, block: createComponent(component) };
    }
    return undefined;
  });
  // The same file version keeps its objects over the reads, and unsaved input keeps its version.
  readonly opened = linkedSignal<{ found?: Opened; dirty: boolean }, Opened | undefined>({
    source: () => ({ found: this.found(), dirty: this.unsaved.dirty() }),
    computation: ({ found, dirty }, previous) => {
      const old = previous?.value;
      const same = old && old.block.data.id === this.componentId();
      return same && (dirty || old.file.hash === found?.file.hash) ? old : found;
    },
  });

  private readonly own = computed(() => {
    const pending = this.pending();
    return pending && pending.componentId === this.componentId() ? pending : undefined;
  });
  /** The definitions of reusable blocks, the same object until one changes. */
  readonly definitions = computed(() => this.data.pipeline()?.blocks ?? [],
    { equal: (a, b) => a.length === b.length && a.every((block, i) => block.hash === b[i].hash && block.name === b[i].name) });
  private readonly read = computed(() => {
    const at = this.opened();
    const definitions = this.definitions();
    return at?.block.chain && openChain(at.file.source, at.block.data, at.block.chain, (data) => {
      const stage = data as StageData;
      return stage.type === 'use' ? definitionOf(definitions, stage.label)?.slots ?? [] : [];
    });
  });
  readonly chain = computed(() => this.own()?.chain ?? this.read());
  readonly tree = computed(() => this.own()?.history.at(-1) ?? this.chain()?.tree ?? []);
  /** The file that the saved blocks are part of. */
  readonly file = computed(() => this.own()?.file ?? this.opened()?.file);

  /** The component with pending changes. */
  readonly changed = computed(() => this.pending()?.componentId);
  readonly change = computed<FileChange | undefined>(() => {
    const pending = this.pending();
    return pending && { name: pending.file.name, before: pending.file, content: pending.chain.build(pending.history.at(-1)!) };
  });
  /** Saved text can be edited: not while changes are pending. */
  readonly editable = computed(() => !!this.data.pipeline()?.editable && !this.pending() && this.draftAllows());
  /** The blocks can be moved, added and deleted: changes of one component at a time, and not over unsaved input. */
  readonly operable = computed(() => !!this.data.pipeline()?.editable && !this.unsaved.dirty()
    && (!this.pending() || !!this.own()) && this.draftAllows() && !this.draft.busy());

  /** Changes of a definition and of the files do not mix. */
  private draftAllows(): boolean {
    return this.drafting() ? this.draft.free(this.componentId()!) : !this.draft.changed();
  }

  /** Adds the tree of a change to the pending ones; returns why it cannot be done. */
  apply(result: Result): string | undefined {
    if ('reason' in result) return result.reason;
    const chain = this.chain()!;
    if (result.tree === this.tree()) return undefined;
    if (this.drafting()) {
      void this.draft.apply(this.componentId()!, fromFile(chain.build(result.tree)));
      return undefined;
    }
    const own = this.own();
    const file = this.file()!;
    // A change that gives the file back leaves nothing pending.
    this.pending.set(chain.build(result.tree) === file.source ? undefined
      : { componentId: this.componentId()!, file, chain, history: [...(own?.history ?? []), result.tree] });
    return undefined;
  }

  add(place: Place, added: Added): { key: number } | { reason: string } {
    const result = this.chain()!.add(this.tree(), place, added);
    const reason = this.apply(result);
    return 'reason' in result ? result : reason ? { reason } : { key: result.key };
  }

  undo() {
    this.pending.update((p) => (p && p.history.length > 1 ? { ...p, history: p.history.slice(0, -1) } : undefined));
  }

  discard() {
    this.pending.set(undefined);
  }
}
