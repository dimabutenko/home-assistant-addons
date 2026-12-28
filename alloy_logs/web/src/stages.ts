// The page of a loki.process: its stages as one list in file order. A stage.match can be opened.
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import type { StageData } from './model/api.ts';
import type { Item, Place } from './model/chain.ts';
import { BUTTONS } from './model/controls.ts';
import { blockId, createStage, dropsByReason, STAGES, stageWith, UseStage } from './model/stage.ts';
import type { Stage } from './model/stage.ts';
import { parts } from './model/use.ts';
import type { Expanded } from './model/use.ts';
import { Data } from './data.ts';
import { Running } from './detail.ts';
import { Editor } from './editor.ts';
import { Expansions } from './expansions.ts';
import { Source } from './panel.ts';
import { TipFor } from './tooltip.ts';

interface Row {
  /** The key in the tree of the editor; a text for a stage of an expansion, which is not in it. */
  key: number | string;
  depth: number;
  /** A slot of a block: where own stages stand. */
  slot?: { name: string; place: Place; empty: boolean };
  /** A stage of the expansion of a block, only shown. */
  fixed?: Expanded;
  stage: Stage;
  /** A place of a reusable block. */
  block?: boolean;
  error?: string;
  /** Of a stage.match or a block: whether its stages are listed. */
  open?: boolean;
  /** All its lines in one; empty without one. */
  comment: string;
  count?: string;
  added: boolean;
  dropped?: string;
  drops: boolean;
  /** Can be a stage of a new block. */
  mark?: Mark;
}

/** A stage among its siblings; `starts` are the positions of all of them, -1 for a block, which a new one cannot hold. */
interface Mark {
  parent: number | null;
  index: number;
  starts: number[];
}

/** Consecutive siblings. */
interface Marked {
  parent: number | null;
  from: number;
  to: number;
  starts: number[];
}

@Component({
  selector: 'app-stages',
  imports: [MatButtonModule, MatCheckboxModule, Running, Source, TipFor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'stages' },
  template: `
    <h2>{{ heading() }}</h2>
    @if (!editor.drafting()) {
      <p class="debug-link"><a [href]="'#/debug/' + editor.componentId()">Debugger: walk real lines through the stages</a></p>
      @if (editor.componentId(); as id) { <app-running bar [componentId]="id" /> }
    }
    <ng-content />
    <ul>
      @for (row of rows(); track row.key) {
        <li class="row" [class.selected]="row.key === selected()">
          @if (row.slot; as slot) {
            <div class="slot" [style.margin-left.px]="row.depth * 24">
              <span>Slot <b>{{ slot.name }}</b>{{ slot.empty ? ': no own stages' : '' }}</span>
              @if (editor.operable()) {
                <button mat-button type="button" class="add-own" [attr.aria-label]="'Add a stage to the slot ' + slot.name"
                  (click)="addAt.emit(slot.place)">+ {{ addStage.label }}</button>
              }
            </div>
          } @else {
          <div class="stage group-{{ group_(row.stage) }}" [class.block]="row.block" [class.fixed]="row.fixed"
            [style.margin-left.px]="row.depth * 24">
            @if (row.open !== undefined) {
              <button type="button" class="arrow" [attr.aria-expanded]="row.open"
                [attr.aria-label]="'Inner stages of ' + row.stage.title + (row.comment && ', ' + row.comment)"
                (click)="toggle($any(row.key))">{{ row.open ? '▾' : '▸' }}</button>
            } @else { <span class="arrow"></span> }
            @if (marking() && row.mark) {
              <mat-checkbox class="mark" [aria-label]="'Put ' + row.stage.title + ' into the block'" [checked]="isMarked(row.mark)"
                (change)="mark(row.mark)" />
            }
            <button type="button" class="pick" [appTip]="row.comment" [attr.aria-current]="row.key === selected()"
              [attr.aria-expanded]="row.fixed ? shownText() === row.key : null" (click)="pick(row)">
              <span class="text">
                <strong>@if (row.block) { <span class="tag">Block</span> }{{ row.stage.title }}</strong>
                @if (row.block || row.fixed) {
                  @if (row.stage.summary(); as summary) { <span class="comment">{{ summary }}</span> }
                }
                @if (row.comment) { <span class="comment">{{ row.comment }}</span> }
                @if (row.error) { <span class="failure">{{ row.error }}</span> }
              </span>
              <span class="meta">
                @if (row.added) { <span>new, not saved</span> }
                @if (row.drops) { <span>drops lines</span> }
                @if (row.count) { <span>{{ row.count }}</span> }
                @if (row.dropped) { <span>{{ row.dropped }}</span> }
              </span>
            </button>
          </div>
          }
        </li>
        @if (row.fixed && shownText() === row.key) {
          <li class="fixed-text" [style.margin-left.px]="row.depth * 24"><app-source [raw]="row.fixed.data.raw" /></li>
        }
      }
    </ul>
    @if (!stages().length) { <p class="where">No stages: the lines pass as they are.</p> }
    <div class="stage-actions">
      @if (marking(); as marked) {
        <button mat-flat-button type="button" class="new-block" [disabled]="!marked.starts.length" (click)="finish()">
          New block from {{ count(marked) }}</button>
        <button mat-button type="button" class="cancel-marking" (click)="marking.set(undefined)">Cancel</button>
        <span>Select one stage, or several which follow each other.</span>
      } @else {
        @if (editor.operable()) {
          <button mat-stroked-button type="button" class="add-stage" [appTip]="addStage.hint('')" (click)="add.emit()">
            + {{ addStage.label }}</button>
        }
        @if (editor.editable() && !editor.drafting() && stages().length) {
          <button mat-button type="button" class="make-block" [appTip]="makeBlock.hint('')" (click)="startMarking()">
            {{ makeBlock.label }}</button>
        }
      }
    </div>
    @if (!editor.drafting() && editor.definitions().length) {
      <p class="block-links">Reusable blocks:
        @for (definition of editor.definitions(); track definition.name) {
          <a [href]="'#/block/' + id(definition)">{{ definition.title || id(definition) }}</a>
        }
      </p>
    }
    @if (reasons().length) {
      <section class="reasons">
        <h3><b>Dropped lines since the start of Alloy</b></h3>
        <dl>@for (reason of reasons(); track reason[0]) { <div><dt>{{ reason[0] }}</dt><dd>{{ number(reason[1]) }}</dd></div> }</dl>
      </section>
    }
  `,
})
export class Stages {
  /** The key of the stage that the side panel shows. */
  readonly selected = input<number | undefined>(undefined);
  readonly picked = output<number>();
  readonly add = output<void>();
  /** A new stage at this place. */
  readonly addAt = output<Place>();
  /** The positions of the stages of a new block. */
  readonly make = output<number[]>();
  protected readonly makeBlock = BUTTONS.makeBlock;
  private readonly expansions = inject(Expansions);
  /** The stage of an expansion whose text is shown. */
  protected readonly shownText = signal<number | string | undefined>(undefined);
  protected readonly editor = inject(Editor);
  private readonly data = inject(Data);
  protected readonly addStage = BUTTONS.addStage;

  protected readonly id = blockId;

  protected readonly heading = computed(() => {
    if (this.editor.drafting()) {
      const definition = this.editor.definitions().find((d) => d.name === this.editor.componentId());
      return `Block "${definition?.title || (definition ? blockId(definition) : '')}"`;
    }
    const block = this.editor.opened()?.block.data;
    return block ? `${block.name} "${block.label}"` : '';
  });
  /** The open matches. */
  private readonly opened = linkedSignal({ source: () => this.editor.componentId(), computation: () => new Set<number>() });

  /** The selection for a new block; undefined: none is made. */
  protected readonly marking = linkedSignal<string, Marked | undefined>({
    source: () => `${this.editor.componentId()} ${this.editor.file()?.hash} ${this.editor.editable()}`,
    computation: () => undefined,
  });

  protected startMarking() {
    this.marking.set({ parent: null, from: 0, to: -1, starts: [] });
  }

  protected isMarked({ parent, index }: Mark) {
    const marked = this.marking();
    return !!marked && marked.parent === parent && index >= marked.from && index <= marked.to;
  }

  /** A click in the same list extends or shortens the run; one in another list starts over. */
  protected mark({ parent, index, starts }: Mark) {
    const marked = this.marking()!;
    let { from, to } = marked;
    if (marked.parent !== parent || to < from) from = to = index;
    else if (index === from) from++;
    else if (index === to) to--;
    else if (index > from && index < to) to = index;
    else {
      from = Math.min(from, index);
      to = Math.max(to, index);
    }
    if (starts.slice(from, to + 1).includes(-1)) from = to = index;
    this.marking.set({ parent, from, to, starts: starts.slice(from, to + 1) });
  }

  protected count({ starts }: Marked) {
    return `${starts.length} ${starts.length === 1 ? 'stage' : 'stages'}`;
  }

  protected finish() {
    this.make.emit(this.marking()!.starts);
    this.marking.set(undefined);
  }

  /** The stages of the tree with the pending changes; an added one tells what its text has. */
  protected readonly stages = computed(() => {
    return this.editor.chain() ? this.editor.tree().map((item) => this.tree(item)) : [];
  });

  private tree(item: Item): Stage {
    const chain = this.editor.chain()!;
    const data = chain.blocks([item])[0] as StageData;
    // The children of a block are its slots; they are listed from the tree.
    const children = data.type === 'use' ? [] : item.children.map((child) => this.tree(child).data);
    return stageWith(this.editor.definitions(), { ...data, args: item.added?.args ?? data.args, stages: children });
  }

  private readonly dropped = computed(() => {
    const now = this.data.samples().now;
    const id = this.editor.componentId();
    return now && id && !this.editor.drafting() ? now.reasons?.[id] ?? {} : undefined;
  });
  protected readonly reasons = computed(() =>
    Object.entries(this.dropped() ?? {}).filter(([, n]) => n > 0).sort(([, a], [, b]) => b - a));

  /** The expansion of every place in the tree, by its key. */
  private readonly expanded = computed(() => {
    const chain = this.editor.chain();
    const file = this.editor.file();
    const out = new Map<number, ReturnType<Expansions['of']>>();
    const walk = (list: readonly Item[]) => list.forEach((item) => {
      const data = chain!.blocks([item])[0] as StageData;
      if (data.type === 'use') out.set(item.key, this.expansions.of(file!.name, chain!.text(this.editor.tree(), item.key)));
      walk(item.children);
    });
    if (chain && file) walk(this.editor.tree());
    return out;
  });

  protected readonly rows = computed<Row[]>(() => {
    const stages = this.stages();
    const tree = this.editor.tree();
    const expanded = this.expanded();
    const lines = this.dropped();
    const opened = this.opened();
    const stagesOf = (key: number): Expanded[] => {
      const answer = expanded.get(key);
      return answer && 'stages' in answer ? answer.stages : [];
    };
    // Every stage that runs counts for its reason, those of the blocks too.
    const running = (list: readonly Item[], shown: Stage[]): Stage[] => list.flatMap((item, i) => {
      const stage = shown[i];
      if (stage instanceof UseStage) return stagesOf(item.key).map((e) => createStage(e.data));
      return [stage, ...running(item.children, stage.children)];
    });
    const counted: Record<string, number> = {};
    for (const stage of running(tree, stages)) dropsByReason([createStage({ ...stage.data, stages: [] })], counted);

    const dropped = (own: Stage[]): string | undefined => {
      const reasons = own.map((s) => s.dropReason()).filter((r) => r !== undefined);
      if (!lines || !reasons.length) return undefined;
      const distinct = [...new Set(reasons)];
      const total = distinct.reduce((sum, r) => sum + (lines[r] ?? 0), 0);
      const shared = distinct.reduce((sum, r) => sum + counted[r], 0);
      // The counter of a reason is one for all stages which have it.
      const where = shared > reasons.length ? `, ${shared} stages` : own.length > 1 ? ' in the block' : '';
      return `${this.number(total)} dropped${where}`;
    };
    const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
    const stageRow = (stage: Stage, key: number | string, depth: number): Row => {
      const match = stage.data.type === 'match';
      const n = stage.children.length;
      return {
        key, stage, depth,
        comment: oneLine(stage.data.comment),
        count: match && n ? `${n} ${n === 1 ? 'stage' : 'stages'}` : undefined,
        added: typeof key === 'number' && key < 0,
        drops: match && stage.values()['action']?.text === 'drop',
      };
    };

    // `parent` is the match which holds the list; absent in a slot, whose stages cannot be made into a block.
    const rows = (list: readonly Item[], shown: Stage[], depth: number, parent?: number | null): Row[] => list.flatMap((item, i) => {
      const stage = shown[i];
      if (stage instanceof UseStage) return blockRows(item, stage, depth);
      const open = stage.data.type === 'match' ? opened.has(item.key) : undefined;
      const row = stageRow(stage, item.key, depth);
      row.open = open;
      if (parent !== undefined) {
        // An added stage has no saved text, so like a block it cannot be in a new one.
        const starts = list.map(({ data }) => (!data || (data as StageData).type === 'use' ? -1 : (data as StageData).start));
        row.mark = { parent, index: i, starts };
      }
      // The counters of a stage that is not saved yet are not there.
      row.dropped = item.key < 0 ? undefined : dropped([createStage({ ...stage.data, stages: [] })]);
      return open ? [row, ...rows(item.children, stage.children, depth + 1, parent === undefined ? undefined : item.key)] : [row];
    });

    const blockRows = (item: Item, stage: UseStage, depth: number): Row[] => {
      const answer = expanded.get(item.key);
      const own = stagesOf(item.key).map((e) => createStage(e.data));
      const open = opened.has(item.key);
      const n = own.length;
      const row: Row = {
        ...stageRow(stage, item.key, depth), block: true, open,
        error: stage.definition?.error ?? (answer && 'error' in answer ? answer.error : undefined),
        count: n ? `${n} ${n === 1 ? 'stage' : 'stages'}` : undefined,
        drops: false,
        dropped: dropped(own),
      };
      if (!open) return [row];
      const slots = new Map(item.children.map((child) => {
        const data = this.editor.chain()!.blocks([child])[0] as StageData;
        return [data.label!, child];
      }));
      const written = (stage.data.slots ?? []).map((slot) => slot.name);
      return [row, ...parts(stage.definition, stagesOf(item.key), written).flatMap((part, i): Row[] => {
        if ('stage' in part) {
          const fixed = part.stage;
          const shownStage = createStage(fixed.data);
          return [{
            ...stageRow(shownStage, `${item.key}:${i}`, depth + 1 + fixed.depth),
            fixed, added: false, count: undefined, dropped: dropped([shownStage]),
          }];
        }
        const slot = slots.get(part.slot);
        if (!slot) return [];
        const children = slot.children.map((child) => this.tree(child));
        const at = depth + 1 + part.depth;
        const header: Row = {
          ...stageRow(stage, slot.key, at), added: false,
          slot: { name: part.slot, empty: !children.length, place: { parent: slot.key, index: children.length, side: 'after' } },
        };
        return [header, ...rows(slot.children, children, at + 1)];
      })];
    };
    return rows(tree, stages, 0, null);
  });

  protected pick(row: Row) {
    if (this.marking()) {
      if (row.mark) this.mark(row.mark);
      return;
    }
    if (typeof row.key === 'number') this.picked.emit(row.key);
    else this.shownText.update((key) => (key === row.key ? undefined : row.key));
  }

  protected number(value: number) {
    return value.toLocaleString('en-US');
  }

  protected group_(stage: Stage) {
    return STAGES[stage.data.type]?.group?.toLowerCase() ?? 'other';
  }

  protected toggle(key: number) {
    this.opened.update((set) => {
      const next = new Set(set);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  /** Lists the inner stages of a match. */
  open(key: number) {
    if (!this.opened().has(key)) this.toggle(key);
  }
}
